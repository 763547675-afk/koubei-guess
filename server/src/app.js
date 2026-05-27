/**
 * 口碑竞猜游戏 - 后端服务主入口
 */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config/default');
const dbModule = require('./models/init');

const app = express();

// ======== 极简暗庄（Shadow Market Maker）配置 ========
const SHADOW_MAKER = {
  triggerRatio: 2.0,                    // 多空比 ≥ 2:1 触发
  cooldownMs: 10 * 60 * 1000,           // 冷却10分钟
  effectMin: 0.03,                      // 影响幅度下限 3%
  effectMax: 0.08,                      // 影响幅度上限 8%
  exitAlpha: 0.5,                       // α高于此值时触发概率大降
};

const shadowState = new Map();          // merchantId → { lastTriggerTime }
const lastShadowEvent = new Map();      // 最近事件，用于WS推送
const merchantNameCache = new Map();    // 商家名缓存

function getMerchantName(merchantId) {
  if (merchantNameCache.has(merchantId)) return merchantNameCache.get(merchantId);
  const merchant = dbModule.queryOne('SELECT name FROM merchants WHERE id = ? AND status = ?', [merchantId, 'approved']);
  if (merchant && merchant.name) {
    merchantNameCache.set(merchantId, merchant.name);
    return merchant.name;
  }
  return null;
}

// ======== 暗庄配置结束 ========

// 中间件
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// 请求日志
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    const status = res.statusCode;
    const color = status >= 400 ? '\x1b[31m' : '\x1b[36m';
    console.log(`${color}${req.method}\x1b[0m ${req.url} → ${status} (${duration}ms)`);
  });
  next();
});

// API路由（初始化数据库后再挂载）
async function startServer() {
  // 校验环境变量
  if (!config.jwtSecret) {
    console.error('\x1b[31m[FATAL]\x1b[0m JWT_SECRET 未配置！请在 server/.env 文件中设置 JWT_SECRET');
    process.exit(1);
  }

  // 先初始化数据库
  await dbModule.initDatabase();
  console.log('✅ 数据库初始化完成');

  // ======== 数据库自动迁移：兑换上限字段 + 索引 ========
  try { dbModule.run('ALTER TABLE merchants ADD COLUMN daily_redeem_limit INTEGER DEFAULT 0'); } catch(e) { /* 字段已存在 */ }
  try { dbModule.run('ALTER TABLE merchants ADD COLUMN daily_total_limit INTEGER DEFAULT 0'); } catch(e) { /* 字段已存在 */ }
  try { dbModule.run('CREATE INDEX IF NOT EXISTS idx_coupons_merchant_used ON coupons(merchant_id, used_at, status)'); } catch(e) { /* 索引已存在 */ }
  try { dbModule.run('CREATE INDEX IF NOT EXISTS idx_coupons_merchant_user ON coupons(merchant_id, used_by, used_at, status)'); } catch(e) { /* 索引已存在 */ }
  // 启动时清理过期邀请码
  try { dbModule.run("UPDATE invite_codes SET status = 'expired' WHERE status = 'active' AND expires_at < datetime('now')"); } catch(e) { /* 表不存在时忽略 */ }
  console.log('✅ 数据库迁移完成');
  // ======== 自动迁移结束 ========

  // 挂载路由（带频率限制）
  const rateLimit = require('./middleware/rateLimit');
  app.use('/api/auth',     rateLimit({ windowMs: 60000, maxRequests: 20, keyPrefix: 'auth' }), require('./routes/auth'));
  app.use('/api/merchant', rateLimit({ windowMs: 10000, maxRequests: 30, keyPrefix: 'merchant' }), require('./routes/merchant'));
  app.use('/api/trade',    rateLimit({ windowMs: 10000, maxRequests: 10, keyPrefix: 'trade' }), require('./routes/trade'));
  app.use('/api/kline',    rateLimit({ windowMs: 10000, maxRequests: 30, keyPrefix: 'kline' }), require('./routes/kline'));
  app.use('/api/reward',   rateLimit({ windowMs: 10000, maxRequests: 10, keyPrefix: 'reward' }), require('./routes/reward'));
  app.use('/api/admin',    rateLimit({ windowMs: 60000, maxRequests: 60, keyPrefix: 'admin' }), require('./routes/admin'));

  // 静态文件
  app.use('/player',   express.static(path.join(__dirname, '../public/player')));
  app.use('/merchant', express.static(path.join(__dirname, '../public/merchant')));
  app.use('/admin',    express.static(path.join(__dirname, '../public/admin')));
  app.use('/display',  express.static(path.join(__dirname, '../public/display')));
  app.use('/tv',       express.static(path.join(__dirname, '../public/tv')));

  // 健康检查
  app.get('/api/health', (req, res) => {
    res.json({
      code: 0, msg: '服务运行中',
      data: { version: '1.0.0', uptime: process.uptime(), timestamp: new Date().toISOString() }
    });
  });

  // ======== 投屏码机制（内存存储，1小时过期） ========
  const displayCodes = new Map(); // code → { merchantId, expiresAt }
  const displayCodeRateLimit = new Map(); // ip → { count, resetAt }
  const jwt = require('jsonwebtoken');

  // 生成投屏码（需要商家 token）
  app.post('/api/display-code', (req, res) => {
    // 简易限流：每 IP 每分钟最多 10 次
    const clientIp = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    const rl = displayCodeRateLimit.get(clientIp) || { count: 0, resetAt: 0 };
    if (now > rl.resetAt) { rl.count = 0; rl.resetAt = now + 60000; }
    rl.count++;
    displayCodeRateLimit.set(clientIp, rl);
    if (rl.count > 10) return res.status(429).json({ code: 429, msg: '请求过于频繁，请稍后再试' });

    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ code: 401, msg: '未登录' });
    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, config.jwtSecret);
      if (decoded.role !== 'merchant') {
        return res.status(403).json({ code: 403, msg: '仅商家可用' });
      }
      const merchant = dbModule.queryOne(
        'SELECT id FROM merchants WHERE owner_id = ? AND status = ? LIMIT 1',
        [decoded.id, 'approved']
      );
      if (!merchant) {
        return res.status(400).json({ code: 400, msg: '您还没有已通过的商家' });
      }
      let code;
      let attempts = 0;
      do {
        code = String(Math.floor(100000 + Math.random() * 900000)); // 6位数字码
        attempts++;
        if (attempts > 100) return res.status(500).json({ code: 500, msg: '投屏码生成失败，请重试' });
      } while (displayCodes.has(code));
      const expiresAt = Date.now() + 3600000; // 1小时
      displayCodes.set(code, { merchantId: merchant.id, expiresAt });
      // 清理过期码
      for (const [k, v] of displayCodes) {
        if (v.expiresAt < now) displayCodes.delete(k);
      }
      res.json({ code: 0, data: { display_code: code, expires_in: 3600 } });
    } catch (e) {
      res.status(401).json({ code: 401, msg: '认证失败' });
    }
  });

  // 验证投屏码（公开，带限流防暴力枚举）
  const displayDataRateLimit = new Map(); // ip → { count, resetAt }
  app.get('/api/display-data', (req, res) => {
    // 简易限流：每 IP 每分钟最多 30 次
    const clientIp = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    const rl = displayDataRateLimit.get(clientIp) || { count: 0, resetAt: 0 };
    if (now > rl.resetAt) { rl.count = 0; rl.resetAt = now + 60000; }
    rl.count++;
    displayDataRateLimit.set(clientIp, rl);
    if (rl.count > 30) return res.status(429).json({ code: 429, msg: '请求过于频繁' });

    const code = req.query.code;
    if (!code || code.length !== 6 || !/^\d{6}$/.test(code)) {
      return res.json({ code: 1, msg: '无效的投屏码' });
    }
    const data = displayCodes.get(code);
    if (!data) {
      return res.json({ code: 1, msg: '投屏码不存在或已过期' });
    }
    if (Date.now() > data.expiresAt) {
      displayCodes.delete(code);
      return res.json({ code: 1, msg: '投屏码已过期，请重新生成' });
    }
    res.json({ code: 0, data: { merchant_id: data.merchantId } });
  });

  // 404
  app.use((req, res) => {
    res.status(404).json({ code: 404, msg: '接口不存在' });
  });

  // 全局错误
  app.use((err, req, res, next) => {
    console.error('\x1b[31m[ERROR]\x1b[0m', err.message);
    res.status(500).json({ code: 500, msg: '服务器内部错误', detail: err.message });
  });

  // 启动HTTP服务
  const PORT = config.port;
  const server = app.listen(PORT, () => {
    console.log('');
    console.log('  ╔══════════════════════════════════════╗');
    console.log('  ║   🎮 口碑竞猜游戏 - 后端服务已启动   ║');
    console.log('  ╠══════════════════════════════════════╣');
    console.log(`  ║   API:  http://localhost:${PORT}/api   ║`);
    console.log(`  ║   玩家: http://localhost:${PORT}/player ║`);
    console.log(`  ║   商家: http://localhost:${PORT}/merchant║`);
    console.log(`  ║   后台: http://localhost:${PORT}/admin   ║`);
    console.log(`  ║   大屏: http://localhost:${PORT}/display ║`);
    console.log(`  ║   投屏: http://localhost:${PORT}/tv       ║`);
    console.log('  ╚══════════════════════════════════════╝');
    console.log('');
    console.log('  测试账号：');
    console.log('  管理员: 13800000001 / admin123');
    console.log('  商家:   13800000002 / merchant123');
    console.log('  玩家:   13900000001 / player123');
    console.log('');
  });

  // WebSocket服务
  const { WebSocketServer } = require('ws');
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Map();
  let wsClientId = 0;

  // ========== WebSocket 心跳机制 ==========
  const HEARTBEAT_INTERVAL = 30000;  // 30秒 ping 一次
  const HEARTBEAT_TIMEOUT  = 90000;  // 90秒无 pong 断开

  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    clients.forEach((client, clientId) => {
      if (now - client.lastPong > HEARTBEAT_TIMEOUT) {
        console.log(`\x1b[33m[WS]\x1b[0m 心跳超时断开: ${clientId} (用户:${client.userId || '未认证'})`);
        client.ws.terminate();
        clients.delete(clientId);
        return;
      }
      client.alive = false;
      client.ws.ping();
    });
  }, HEARTBEAT_INTERVAL);

  wss.on('connection', (ws) => {
    const clientId = 'ws-' + (++wsClientId);
    console.log(`\x1b[36m[WS]\x1b[0m 新连接: ${clientId}，当前连接数: ${clients.size + 1}`);

    clients.set(clientId, {
      ws: ws,
      userId: null,
      subscriptions: new Set(),
      lastPong: Date.now(),
      alive: true
    });

    ws.on('pong', () => {
      const client = clients.get(clientId);
      if (client) {
        client.alive = true;
        client.lastPong = Date.now();
      }
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data);
        const client = clients.get(clientId);
        if (msg.type === 'auth') {
          const jwt = require('jsonwebtoken');
          const decoded = jwt.verify(msg.token, config.jwtSecret);
          client.userId = decoded.id;
          console.log(`\x1b[36m[WS]\x1b[0m ${clientId} 用户 ${decoded.id} 已认证`);
        }
        if (msg.type === 'subscribe') {
          client.subscriptions.add(msg.merchant_id);
        }
        if (msg.type === 'unsubscribe') {
          client.subscriptions.delete(msg.merchant_id);
        }
      } catch (e) {
        ws.send(JSON.stringify({ type: 'error', msg: '消息格式错误' }));
      }
    });

    ws.on('close', () => {
      const client = clients.get(clientId);
      const uid = client?.userId || '未认证';
      clients.delete(clientId);
      console.log(`\x1b[36m[WS]\x1b[0m 连接关闭: ${clientId} (用户:${uid})，当前连接数: ${clients.size}`);
    });
  });

  // ======== 混合价格引擎 ========
  // 压力队列：merchant_id → [{ pressure, timestamp }]
  const pressureQueue = new Map();
  // 趋势追踪：merchant_id → { direction: 'up'|'down', count: N }
  const trendTracker = new Map();
  // 基础价记录：merchant_id → 首次 reputation（用于均值回归）
  const basePrices = new Map();

  // 全局接口：往压力队列写数据（trade.js 和 merchant.js 调用）
  global.pushPricePressure = function(merchantId, pressure) {
    if (!pressureQueue.has(merchantId)) pressureQueue.set(merchantId, []);
    pressureQueue.get(merchantId).push({ pressure, timestamp: Date.now() });
  };

  // 计算活跃度评分α（per-merchant）
  function calcAlpha(merchantId) {
    const mins = config.priceEngine.alphaWindowMinutes;
    // 从orders表统计该商家近期交易数（比chip_logs更直接，且带merchant_id）
    const recentTrades = dbModule.queryOne(
      `SELECT COUNT(*) as cnt FROM orders WHERE merchant_id = ? AND created_at > datetime('now', '-${mins} minutes')`,
      [merchantId]
    );
    const tradeCount = recentTrades?.cnt || 0;
    const alpha = Math.min(config.priceEngine.alphaMax, tradeCount / config.priceEngine.alphaTradeThreshold);
    return alpha;
  }

  // 消费压力队列
  function consumePressure(merchantId) {
    const queue = pressureQueue.get(merchantId);
    if (!queue || queue.length === 0) return 0;

    const now = Date.now();
    const decayMs = config.priceEngine.pressureDecayMs;
    // 过滤过期压力
    const valid = queue.filter(p => (now - p.timestamp) < decayMs);
    pressureQueue.set(merchantId, []); // 清空已消费的

    // 汇总有效压力
    return valid.reduce((sum, p) => sum + p.pressure, 0);
  }

  // 随机分量（带脉冲波动、趋势惯性和均值回归）
  function randomComponent(merchantId, currentPrice) {
    const cfg = config.priceEngine;

    // 根据概率抽签决定本tick的波动率档位
    const roll = Math.random();
    let volatility;
    if (roll < cfg.megaSurgeProbability) {
      // 大脉冲（5%）：过山车级波动
      volatility = cfg.megaSurgeVolatilityMin + Math.random() * (cfg.megaSurgeVolatilityMax - cfg.megaSurgeVolatilityMin);
    } else if (roll < cfg.megaSurgeProbability + cfg.surgeProbability) {
      // 普通脉冲（15%）：明显波动
      volatility = cfg.surgeVolatilityMin + Math.random() * (cfg.surgeVolatilityMax - cfg.surgeVolatilityMin);
    } else {
      // 常态（80%）：温和波动
      volatility = cfg.randomVolatilityMin + Math.random() * (cfg.randomVolatilityMax - cfg.randomVolatilityMin);
    }

    // 基础随机
    let direction = Math.random() - 0.5; // -0.5 ~ 0.5

    // 趋势惯性
    const trend = trendTracker.get(merchantId);
    if (trend && trend.count >= cfg.trendInertiaThreshold) {
      const bonus = cfg.trendInertiaBonus;
      direction += trend.direction === 'up' ? bonus : -bonus;
    }

    // 均值回归
    const base = basePrices.get(merchantId) || cfg.basePriceReference;
    const deviation = (currentPrice - base) / base;
    if (Math.abs(deviation) > cfg.meanReversionThreshold) {
      // 偏离过大，拉回
      direction -= Math.sign(deviation) * cfg.meanReversionStrength * Math.abs(deviation);
    }

    return direction * volatility;
  }

  // ======== 极简暗庄剧本杀引擎（只做 stab 逆势收割） ========
  function maybeTriggerShadowMaker(merchantId, currentPrice) {
    const now = Date.now();
    const state = shadowState.get(merchantId) || { lastTriggerTime: 0 };

    // 1. α衰减：越热闹，触发概率越低
    const alpha = calcAlpha(merchantId);
    const alphaDecay = Math.max(0, 1 - alpha / SHADOW_MAKER.exitAlpha);
    if (Math.random() > alphaDecay) {
      return null;
    }

    // 2. 冷却检查
    if (now - state.lastTriggerTime < SHADOW_MAKER.cooldownMs) {
      return null;
    }

    // 3. 统计多空比（最近2分钟开仓方向）
    const votes = dbModule.queryOne(`
      SELECT 
        SUM(CASE WHEN direction = 'long' THEN 1 ELSE 0 END) as longCount,
        SUM(CASE WHEN direction = 'short' THEN 1 ELSE 0 END) as shortCount
      FROM orders 
      WHERE merchant_id = ? AND created_at > datetime('now', '-2 minutes')
    `, [merchantId]);

    const longCount = votes?.longCount || 0;
    const shortCount = votes?.shortCount || 0;

    let majorityDirection = null;
    if (longCount >= 2 && longCount / Math.max(shortCount, 1) >= SHADOW_MAKER.triggerRatio) {
      majorityDirection = 'long';
    } else if (shortCount >= 2 && shortCount / Math.max(longCount, 1) >= SHADOW_MAKER.triggerRatio) {
      majorityDirection = 'short';
    }

    if (!majorityDirection) {
      return null;
    }

    // 4. stab：逆势收割，力度随α衰减
    const effectDecay = 0.3 + alphaDecay * 0.7;
    const effect = (SHADOW_MAKER.effectMin + Math.random() * (SHADOW_MAKER.effectMax - SHADOW_MAKER.effectMin)) * effectDecay;
    // 多数做多→暗庄砸盘，多数做空→暗庄拉升
    const priceEffect = majorityDirection === 'long'
      ? -(currentPrice * effect)
      : (currentPrice * effect);

    // 5. 更新状态
    state.lastTriggerTime = now;
    shadowState.set(merchantId, state);

    // 6. 生成简单文案
    const merchantName = getMerchantName(merchantId) || '某商家';
    const actionWord = majorityDirection === 'long' ? '抛售' : '抄底';
    const veilMessage = '⚠️ 市场出现异动';

    const event = {
      merchantId,
      merchantName,
      direction: majorityDirection,
      priceEffect: parseFloat(priceEffect.toFixed(2)),
      veilMessage,
      timestamp: now,
    };

    lastShadowEvent.set(merchantId, event);
    console.log(`[SHADOW] 商家:${merchantId} 多数:${majorityDirection} 逆势${actionWord} 价格影响:${priceEffect.toFixed(2)}`);

    return event;
  }

  // ======== 暗庄引擎结束 ========

  // 初始化基础价
  const initMerchants = dbModule.queryAll("SELECT id, reputation FROM merchants WHERE status = 'approved'");
  initMerchants.forEach(m => {
    basePrices.set(m.id, m.reputation);
    trendTracker.set(m.id, { direction: 'up', count: 0 });
  });

  // 每3秒：混合价格计算 + 快照 + 自动结算 + 推送
  setInterval(() => {
    const merchants = dbModule.queryAll("SELECT id, reputation FROM merchants WHERE status = 'approved'");
    const now = new Date().toISOString();

    const updatedPrices = {};
    dbModule.transaction(() => {
      merchants.forEach(m => {
        const oldRep = m.reputation;

        // 确保基础价存在
        if (!basePrices.has(m.id)) {
          basePrices.set(m.id, oldRep);
          trendTracker.set(m.id, { direction: 'up', count: 0 });
        }

        // per-merchant活跃度α
        const alpha = calcAlpha(m.id);

        // 随机分量
        const randomPart = randomComponent(m.id, oldRep);

        // 真实分量（消费压力队列）
        const rawPressure = consumePressure(m.id);
        // 压力归一化：用pressureNormFactor替代totalPoolLimit，避免真实分量被碾压
        // 小额交易(10)→0.1，中额(1000)→10，大额(50000)→clamp到maxPressureEffect
        const normFactor = config.priceEngine.pressureNormFactor;
        const maxEffect = config.priceEngine.maxPressureEffect;
        const realPart = Math.max(-maxEffect, Math.min(maxEffect, rawPressure / normFactor));
        console.log('[PRESSURE DEBUG] 原始压力汇总:', rawPressure, ' 归一化后:', realPart);

        // 混合：随机 × (1-α) + 真实 × α
        const mixedChange = randomPart * (1 - alpha) + realPart * alpha;

        // [BUG-2验证] 临时日志：观察热门/冷门商家alpha差异
        console.log(`[Tick] 商家:${m.id} alpha:${alpha.toFixed(4)} 随机分量:${randomPart.toFixed(4)} 真实分量:${realPart.toFixed(4)} 混合变化:${mixedChange.toFixed(4)} 当前价:${oldRep.toFixed(2)}`);

        // ===== 暗庄剧本杀叠加 =====
        const shadowEvent = maybeTriggerShadowMaker(m.id, oldRep + mixedChange);
        let shadowEffect = 0;
        if (shadowEvent) shadowEffect = shadowEvent.priceEffect;
        // ===== 暗庄叠加结束 =====

        const newRep = Math.max(config.priceEngine.minPrice, parseFloat((oldRep + mixedChange + shadowEffect).toFixed(2)));
        dbModule.run('UPDATE merchants SET reputation = ? WHERE id = ?', [newRep, m.id]);
        updatedPrices[m.id] = newRep;

        // 更新趋势追踪
        const trend = trendTracker.get(m.id);
        const moveDir = newRep > oldRep ? 'up' : (newRep < oldRep ? 'down' : trend.direction);
        if (moveDir === trend.direction) {
          trend.count = Math.min(trend.count + 1, 10);
        } else {
          trend.direction = moveDir;
          trend.count = 1;
        }

        // 写入快照
        const vol = Math.floor(Math.random() * 500 + 100);
        const high = parseFloat(Math.max(oldRep, newRep) + Math.random() * 2).toFixed(2);
        const low = parseFloat(Math.min(oldRep, newRep) - Math.random() * 2).toFixed(2);
        try {
          dbModule.run(
            `INSERT INTO reputation_snapshots (merchant_id, open_price, close_price, high_price, low_price, volume, period, timestamp)
             VALUES (?, ?, ?, ?, ?, ?, 'sec', ?)`,
            [m.id, oldRep, newRep, high, low, vol, now]
          );
          dbModule.run(
            `INSERT INTO reputation_snapshots (merchant_id, open_price, close_price, high_price, low_price, volume, period, timestamp)
             VALUES (?, ?, ?, ?, ?, ?, '1min', ?)`,
            [m.id, oldRep, newRep, high, low, vol, now]
          );
        } catch(e) { /* 忽略快照写入失败 */ }
      });
    });

    // 自动结算检查：遍历所有持仓，检查是否触发自动结算（含穿仓豁免）
    try {
      const positions = dbModule.queryAll(`
        SELECT p.id, p.user_id, p.order_id, p.direction, p.leverage, p.margin, p.open_price, p.merchant_id
        FROM positions p
      `);
      positions.forEach(p => {
        const currentPrice = updatedPrices[p.merchant_id];
        if (!currentPrice) return;
        // 自动结算价：做多时价格跌到开仓价的 (1 - 1/杠杆*0.9) 以下；做空时价格涨到 (1 + 1/杠杆*0.9) 以上
        let shouldLiquidate = false;
        if (p.direction === 'long') {
          const liqPrice = p.open_price * (1 - 1 / p.leverage * 0.9);
          if (currentPrice <= liqPrice) shouldLiquidate = true;
        } else {
          const liqPrice = p.open_price * (1 + 1 / p.leverage * 0.9);
          if (currentPrice >= liqPrice) shouldLiquidate = true;
        }
        if (shouldLiquidate) {
          // 计算实际盈亏
          const priceChangePercent = (currentPrice - p.open_price) / p.open_price;
          let pnl;
          if (p.direction === 'long') {
            pnl = p.margin * p.leverage * priceChangePercent;
          } else {
            pnl = p.margin * p.leverage * (-priceChangePercent);
          }
          const returnAmount = Math.max(p.margin + pnl, 0); // 保证金+盈亏，最低0（穿仓豁免）

          // 更新余额（不低于0）
          const user = dbModule.queryOne('SELECT chips FROM users WHERE id = ?', [p.user_id]);
          const oldChips = Number(user?.chips || 0);
          const newChips = Math.max(oldChips - p.margin + returnAmount, 0); // 扣保证金+返还
          dbModule.run('UPDATE users SET chips = ? WHERE id = ?', [newChips, p.user_id]);

          // 平仓
          dbModule.run(`UPDATE orders SET close_price = ?, pnl = ?, status = 'closed', closed_at = datetime('now') WHERE id = ?`,
            [currentPrice, parseFloat(pnl.toFixed(2)), p.order_id]);
          dbModule.run('DELETE FROM positions WHERE id = ?', [p.id]);
          dbModule.run(`INSERT INTO chip_logs (user_id, amount, type, reference_id, balance_after) VALUES (?, ?, 'liquidation', ?, ?)`,
            [p.user_id, parseFloat((newChips - oldChips).toFixed(2)), p.order_id, newChips]);

          if (oldChips - p.margin + returnAmount < 0) {
            console.warn(`\x1b[33m[穿仓豁免]\x1b[0m 用户${p.user_id} 余额${oldChips} 亏损${(pnl).toFixed(2)} 豁免${(-(oldChips - p.margin + returnAmount)).toFixed(2)}`);
          }
          console.log(`\x1b[31m[LIQUIDATION]\x1b[0m 用户${p.user_id} 持仓${p.id} 自动结算，盈亏${pnl.toFixed(2)}，余额${oldChips}→${newChips}`);
        }
      });
    } catch(e) {
      console.error('[自动结算检查异常]', e.message);
    }

    // 仅在有WS客户端时才推送
    if (clients.size > 0) {
      // 推送的是更新后的新值（与K线/持仓查询一致）
      clients.forEach((client) => {
        if (client.ws.readyState !== 1) return;
        const subscribedMerchants = merchants.filter(m => client.subscriptions.has(m.id));
        if (subscribedMerchants.length === 0) return;
        const prices = {};
        subscribedMerchants.forEach(m => { prices[m.id] = updatedPrices[m.id]; });
        client.ws.send(JSON.stringify({ type: 'price_update', data: prices, timestamp: new Date().toISOString() }));
        // 推送暗庄事件（10秒内的新鲜事件）
        subscribedMerchants.forEach(m => {
          const se = lastShadowEvent.get(m.id);
          if (se && Date.now() - se.timestamp < 10000) {
            client.ws.send(JSON.stringify({
              type: 'shadow_event',
              data: {
                merchant_id: se.merchantId,
                merchant_name: se.merchantName,
                veil_message: se.veilMessage,
              },
              timestamp: new Date().toISOString(),
            }));
          }
        });
      });
    }
  }, config.priceEngine.tickInterval);

  // ======== 定时任务 ========

  // 每10分钟：兑换券自动过期
  setInterval(() => {
    try {
      const result = dbModule.run(
        `UPDATE coupons SET status = 'expired' WHERE status = 'unused' AND expires_at < datetime('now')`
      );
      if (result.changes > 0) {
        console.log(`\x1b[33m[COUPON]\x1b[0m ${result.changes}张兑换券已自动过期`);
      }
    } catch(e) {
      console.error('[兑换券过期检查异常]', e.message);
    }
  }, 600000); // 10分钟

  // === P0-6：每分钟回收过期的核销码（pending_verify → unused） ===

  // === 邀请码过期：每10分钟扫描 ===
  setInterval(() => {
    try {
      const result = dbModule.run(
        "UPDATE invite_codes SET status = 'expired' WHERE status = 'active' AND expires_at < datetime('now')"
      );
      if (result.changes > 0) {
        console.log(`\x1b[33m[INVITE]\x1b[0m ${result.changes} 个邀请码已过期`);
      }
    } catch(e) { /* 忽略 */ }
  }, 600000);

  setInterval(() => {
    try {
      const now = new Date().toISOString();
      const result = dbModule.run(
        `UPDATE coupons
         SET status = 'unused',
             redeem_code = NULL,
             redeem_code_expires_at = NULL
         WHERE status = 'pending_verify'
           AND redeem_code_expires_at IS NOT NULL
           AND redeem_code_expires_at < ?`,
        [now]
      );
      if (result.changes > 0) {
        console.log(`\x1b[33m[P0-6]\x1b[0m 回收了 ${result.changes} 张过期核销码`);
      }
    } catch(e) {
      console.error('[P0-6] 回收过期核销码异常:', e.message);
    }
  }, 60000); // 每分钟检查一次
  // === P0-6 结束 ===

  // 每6小时：数据库自动备份
  const fs = require('fs');
  setInterval(() => {
    try {
      const dbPath = config.dbPath;
      const backupDir = path.join(path.dirname(dbPath), 'backups');
      if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
      const backupPath = path.join(backupDir, `koubei-${ts}.db`);
      if (fs.existsSync(dbPath)) {
        fs.copyFileSync(dbPath, backupPath);
        // 保留最近10个备份
        const files = fs.readdirSync(backupDir).filter(f => f.startsWith('koubei-')).sort();
        while (files.length > 10) {
          fs.unlinkSync(path.join(backupDir, files.shift()));
        }
        console.log(`\x1b[36m[BACKUP]\x1b[0m 数据库已备份: ${backupPath}`);
      }
    } catch(e) {
      console.error('[数据库备份异常]', e.message);
    }
  }, 21600000); // 6小时

  // 启动时立即执行一次过期检查
  try {
    dbModule.run(`UPDATE coupons SET status = 'expired' WHERE status = 'unused' AND expires_at < datetime('now')`);
  } catch(e) { /* 忽略 */ }

  // 优雅关闭
  function gracefulShutdown(signal) {
    console.log(`\n收到 ${signal}，正在关闭服务...`);
    clearInterval(heartbeatTimer);
    // 关闭所有WS连接
    clients.forEach((client, clientId) => {
      client.ws.terminate();
    });
    clients.clear();
    dbModule.saveDb();
    server.close();
    process.exit(0);
  }
  process.on('SIGINT',  () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer().catch(err => {
  console.error('启动失败:', err);
  process.exit(1);
});
