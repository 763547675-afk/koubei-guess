/**
 * 口碑竞猜游戏 - 管理后台路由（增强版）
 */
const express = require('express');
const db = require('../models/init');
const config = require('../config/default');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

// ============ 数据看板 ============
router.get('/dashboard', auth, requireRole('admin'), (req, res) => {
  const totalUsers = db.queryOne("SELECT COUNT(*) as count FROM users WHERE role = 'player'").count;
  const totalMerchants = db.queryOne('SELECT COUNT(*) as count FROM merchants').count;
  const pendingMerchants = db.queryOne("SELECT COUNT(*) as count FROM merchants WHERE status = 'pending'").count;
  const totalOrders = db.queryOne('SELECT COUNT(*) as count FROM orders').count;
  const totalChips = db.queryOne('SELECT SUM(chips) as total FROM users').total || 0;
  const openPositions = db.queryOne("SELECT COUNT(*) as count FROM positions WHERE status = 'open'").count;

  const today = new Date().toISOString().split('T')[0];
  const todayUsers = db.queryOne("SELECT COUNT(*) as count FROM users WHERE created_at >= ?", [today]).count;
  const todayOrders = db.queryOne("SELECT COUNT(*) as count FROM orders WHERE created_at >= ?", [today]).count;

  // 近7天交易趋势
  const trend7d = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().split('T')[0];
    const dayOrders = db.queryOne("SELECT COUNT(*) as count FROM orders WHERE date(created_at) = ?", [dateStr]).count;
    const dayVolume = db.queryOne("SELECT COALESCE(SUM(margin), 0) as total FROM orders WHERE date(created_at) = ?", [dateStr]).total;
    trend7d.push({ date: dateStr, orders: dayOrders, volume: parseFloat(dayVolume) || 0 });
  }

  // 活跃商家TOP5
  const topMerchants = db.queryAll(`
    SELECT m.id, m.name, m.reputation, m.popularity, m.category,
           (SELECT COUNT(*) FROM positions p WHERE p.merchant_id = m.id AND p.status = 'open') as open_positions
    FROM merchants m WHERE m.status = 'approved'
    ORDER BY open_positions DESC LIMIT 5
  `);

  // 最近交易
  const recentOrders = db.queryAll(`
    SELECT o.id, o.user_id, o.merchant_id, o.direction, o.leverage, o.margin,
           o.fee, o.status, o.created_at, u.nickname as user_name, m.name as merchant_name
    FROM orders o
    JOIN users u ON o.user_id = u.id
    JOIN merchants m ON o.merchant_id = m.id
    ORDER BY o.created_at DESC LIMIT 10
  `);

  res.json({
    code: 0,
    data: {
      total_users: totalUsers, total_merchants: totalMerchants,
      pending_merchants: pendingMerchants, total_orders: totalOrders,
      total_chips: parseFloat(totalChips.toFixed(2)),
      open_positions: openPositions,
      today_new_users: todayUsers, today_new_orders: todayOrders,
      trend_7d: trend7d,
      top_merchants: topMerchants,
      recent_orders: recentOrders
    }
  });
});

// ============ 商家管理 ============

// 商家列表
router.get('/merchants', auth, requireRole('admin'), (req, res) => {
  const { status, keyword, page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = 'SELECT m.*, u.nickname as owner_name FROM merchants m JOIN users u ON m.owner_id = u.id WHERE 1=1';
  const params = [];
  if (status) { sql += ' AND m.status = ?'; params.push(status); }
  if (keyword) { sql += ' AND (m.name LIKE ? OR m.category LIKE ?)'; params.push(`%${keyword}%`, `%${keyword}%`); }
  sql += ' ORDER BY m.created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(pageSize), Number(offset));

  const merchants = db.queryAll(sql, params);

  // 获取总数
  let countSql = 'SELECT COUNT(*) as count FROM merchants m WHERE 1=1';
  const countParams = [];
  if (status) { countSql += ' AND m.status = ?'; countParams.push(status); }
  if (keyword) { countSql += ' AND (m.name LIKE ? OR m.category LIKE ?)'; countParams.push(`%${keyword}%`, `%${keyword}%`); }
  const total = db.queryOne(countSql, countParams).count;

  res.json({ code: 0, data: { list: merchants, total, page: Number(page), pageSize: Number(pageSize) } });
});

// 商家详情
router.get('/merchants/:id', auth, requireRole('admin'), (req, res) => {
  const merchant = db.queryOne('SELECT m.*, u.nickname as owner_name, u.phone as owner_phone FROM merchants m JOIN users u ON m.owner_id = u.id WHERE m.id = ?', [req.params.id]);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  // 奖池配置
  const prizes = db.queryAll('SELECT * FROM prize_pools WHERE merchant_id = ? ORDER BY chip_cost', [req.params.id]);

  // 当前持仓
  const positions = db.queryAll(`
    SELECT p.*, u.nickname as user_name FROM positions p
    JOIN users u ON p.user_id = u.id
    WHERE p.merchant_id = ? AND p.status = 'open'
    ORDER BY p.created_at DESC LIMIT 20
  `, [req.params.id]);

  // 口碑历史（最近30条）
  const snapshots = db.queryAll(
    "SELECT * FROM reputation_snapshots WHERE merchant_id = ? ORDER BY timestamp DESC LIMIT 30",
    [req.params.id]
  );

  // 评价
  const reviews = db.queryAll(`
    SELECT r.*, u.nickname as user_name FROM reviews r
    JOIN users u ON r.user_id = u.id
    WHERE r.merchant_id = ? ORDER BY r.created_at DESC LIMIT 20
  `, [req.params.id]);

  res.json({ code: 0, data: { merchant, prizes, positions, snapshots, reviews } });
});

// 审核商家
router.put('/merchants/:id/review', auth, requireRole('admin'), (req, res) => {
  const { action, reason } = req.body;
  if (!['approve', 'reject'].includes(action)) return res.status(400).json({ code: 400, msg: '操作只能是approve或reject' });

  const merchant = db.queryOne('SELECT * FROM merchants WHERE id = ?', [req.params.id]);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  const newStatus = action === 'approve' ? 'approved' : 'rejected';
  const newVerified = action === 'approve' ? 1 : 0;
  const rejectReason = action === 'reject' ? (reason || '') : '';

  db.run("UPDATE merchants SET status = ?, is_verified = ?, reject_reason = ?, updated_at = datetime('now') WHERE id = ?",
    [newStatus, newVerified, rejectReason, req.params.id]);

  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, 'merchant', ?, ?)`,
    [req.user.id, action, req.params.id, JSON.stringify({ merchantName: merchant.name, status: newStatus, reason: rejectReason })]);

  res.json({ code: 0, msg: action === 'approve' ? '商家已通过审核' : '商家已拒绝' });
});

// 封禁/解封商家
router.put('/merchants/:id/ban', auth, requireRole('admin'), (req, res) => {
  const { action, reason } = req.body;
  const merchant = db.queryOne('SELECT * FROM merchants WHERE id = ?', [req.params.id]);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  const newStatus = action === 'ban' ? 'banned' : 'approved';
  db.run("UPDATE merchants SET status = ?, updated_at = datetime('now') WHERE id = ?", [newStatus, req.params.id]);
  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, 'merchant', ?, ?)`,
    [req.user.id, action, req.params.id, JSON.stringify({ merchantName: merchant.name, newStatus, reason: reason || '' })]);

  res.json({ code: 0, msg: action === 'ban' ? '商家已封禁' : '商家已解封' });
});

// ============ 用户管理 ============

// 用户列表
router.get('/users', auth, requireRole('admin'), (req, res) => {
  const { role, keyword, page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = 'SELECT id, phone, nickname, role, is_verified, chips, level, xp, streak, status, created_at FROM users WHERE 1=1';
  const params = [];
  if (role) { sql += ' AND role = ?'; params.push(role); }
  if (keyword) { sql += ' AND (nickname LIKE ? OR phone LIKE ?)'; params.push(`%${keyword}%`, `%${keyword}%`); }
  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(pageSize), Number(offset));

  const users = db.queryAll(sql, params);

  // 总数
  let countSql = 'SELECT COUNT(*) as count FROM users WHERE 1=1';
  const countParams = [];
  if (role) { countSql += ' AND role = ?'; countParams.push(role); }
  if (keyword) { countSql += ' AND (nickname LIKE ? OR phone LIKE ?)'; countParams.push(`%${keyword}%`, `%${keyword}%`); }
  const total = db.queryOne(countSql, countParams).count;

  res.json({ code: 0, data: { list: users, total, page: Number(page), pageSize: Number(pageSize) } });
});

// 用户详情
router.get('/users/:id', auth, requireRole('admin'), (req, res) => {
  const user = db.queryOne('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return res.status(404).json({ code: 404, msg: '用户不存在' });

  // 最近交易
  const recentOrders = db.queryAll(`
    SELECT o.*, m.name as merchant_name FROM orders o
    JOIN merchants m ON o.merchant_id = m.id
    WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT 10
  `, [req.params.id]);

  // 当前持仓
  const openPositions = db.queryAll(`
    SELECT p.*, m.name as merchant_name FROM positions p
    JOIN merchants m ON p.merchant_id = m.id
    WHERE p.user_id = ? AND p.status = 'open'
  `, [req.params.id]);

  // 兑换券
  const coupons = db.queryAll(
    "SELECT * FROM coupons WHERE user_id = ? ORDER BY created_at DESC LIMIT 10",
    [req.params.id]
  );

  res.json({ code: 0, data: { user, recentOrders, openPositions, coupons } });
});

// 封禁/解封用户
router.put('/users/:id/status', auth, requireRole('admin'), (req, res) => {
  const { action, reason } = req.body;
  if (!['ban', 'unban'].includes(action)) return res.status(400).json({ code: 400, msg: '操作只能是ban或unban' });

  const user = db.queryOne('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return res.status(404).json({ code: 404, msg: '用户不存在' });
  if (user.role === 'admin') return res.status(403).json({ code: 403, msg: '不能封禁管理员' });

  const newStatus = action === 'ban' ? 'banned' : 'active';
  db.run("UPDATE users SET status = ? WHERE id = ?", [newStatus, req.params.id]);

  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, 'user', ?, ?)`,
    [req.user.id, action === 'ban' ? 'ban_user' : 'unban_user', req.params.id,
     JSON.stringify({ userName: user.nickname, newStatus, reason: reason || '' })]);

  res.json({ code: 0, msg: action === 'ban' ? '用户已封禁' : '用户已解封' });
});

// 调整用户筹码
router.put('/users/:id/chips', auth, requireRole('admin'), (req, res) => {
  const { amount, reason } = req.body;
  if (typeof amount !== 'number' || amount === 0) return res.status(400).json({ code: 400, msg: 'amount必须为非0数字' });

  const user = db.queryOne('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return res.status(404).json({ code: 404, msg: '用户不存在' });

  const newChips = Math.max(0, user.chips + amount);
  db.run("UPDATE users SET chips = ? WHERE id = ?", [newChips, req.params.id]);

  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, 'user', ?, ?)`,
    [req.user.id, 'adjust_chips', req.params.id,
     JSON.stringify({ userName: user.nickname, oldChips: user.chips, amount, newChips, reason: reason || '' })]);

  res.json({ code: 0, msg: `筹码已调整${amount > 0 ? '+' : ''}${amount}`, data: { newChips } });
});

// 设置用户认证状态
router.put('/users/:id/verify', auth, requireRole('admin'), (req, res) => {
  const { verified } = req.body;
  if (typeof verified !== 'boolean') return res.status(400).json({ code: 400, msg: 'verified必须为boolean' });

  const user = db.queryOne('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!user) return res.status(404).json({ code: 404, msg: '用户不存在' });

  db.run("UPDATE users SET is_verified = ? WHERE id = ?", [verified ? 1 : 0, req.params.id]);

  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, 'user', ?, ?)`,
    [req.user.id, verified ? 'verify_user' : 'unverify_user', req.params.id,
     JSON.stringify({ userName: user.nickname, verified })]);

  res.json({ code: 0, msg: verified ? '用户已认证' : '用户认证已取消' });
});

// ============ 游戏参数 ============

// 获取参数
router.get('/config', auth, requireRole('admin'), (req, res) => {
  res.json({ code: 0, data: config.game });
});

// 修改参数
router.put('/config', auth, requireRole('admin'), (req, res) => {
  const updates = req.body;
  const allowedKeys = ['totalPoolLimit', 'popularityFloor', 'coldStartThreshold', 'coldStartWeight', 'coldStartRange'];
  const allowedNested = {
    priceLimit: ['verified', 'normal'],
    dailyCheckin: ['chips', 'streakBonus'],
    leverageFeeRate: ['1', '5', '10', '20', '50']
  };

  const changes = [];

  // 处理顶级参数
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      const oldVal = config.game[key];
      config.game[key] = typeof oldVal === 'number' ? Number(updates[key]) : updates[key];
      if (oldVal !== config.game[key]) {
        changes.push({ key, oldValue: oldVal, newValue: config.game[key] });
      }
    }
  }

  // 处理嵌套参数
  for (const [parent, childKeys] of Object.entries(allowedNested)) {
    if (updates[parent] && typeof updates[parent] === 'object') {
      for (const childKey of childKeys) {
        if (updates[parent][childKey] !== undefined) {
          const oldVal = config.game[parent][childKey];
          config.game[parent][childKey] = typeof oldVal === 'number' ? Number(updates[parent][childKey]) : updates[parent][childKey];
          if (oldVal !== config.game[parent][childKey]) {
            changes.push({ key: `${parent}.${childKey}`, oldValue: oldVal, newValue: config.game[parent][childKey] });
          }
        }
      }
    }
  }

  // 记录操作日志
  if (changes.length > 0) {
    db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, 'config', 'game', ?)`,
      [req.user.id, 'update_config', JSON.stringify(changes)]);
  }

  res.json({ code: 0, msg: '参数已更新', data: { changes } });
});

// ============ 交易监控 ============

// 持仓列表
router.get('/positions', auth, requireRole('admin'), (req, res) => {
  const { status = 'open', merchant_id, page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = `
    SELECT p.*, u.nickname as user_name, m.name as merchant_name, m.reputation as current_price
    FROM positions p
    JOIN users u ON p.user_id = u.id
    JOIN merchants m ON p.merchant_id = m.id
    WHERE p.status = ?
  `;
  const params = [status];
  if (merchant_id) { sql += ' AND p.merchant_id = ?'; params.push(merchant_id); }
  sql += ' ORDER BY p.created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(pageSize), Number(offset));

  const positions = db.queryAll(sql, params);

  res.json({ code: 0, data: { list: positions, page: Number(page), pageSize: Number(pageSize) } });
});

// 订单列表
router.get('/orders', auth, requireRole('admin'), (req, res) => {
  const { direction, merchant_id, user_id, page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = `
    SELECT o.*, u.nickname as user_name, m.name as merchant_name
    FROM orders o
    JOIN users u ON o.user_id = u.id
    JOIN merchants m ON o.merchant_id = m.id
    WHERE 1=1
  `;
  const params = [];
  if (direction) { sql += ' AND o.direction = ?'; params.push(direction); }
  if (merchant_id) { sql += ' AND o.merchant_id = ?'; params.push(merchant_id); }
  if (user_id) { sql += ' AND o.user_id = ?'; params.push(user_id); }
  sql += ' ORDER BY o.created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(pageSize), Number(offset));

  const orders = db.queryAll(sql, params);

  res.json({ code: 0, data: { list: orders, page: Number(page), pageSize: Number(pageSize) } });
});

// 交易统计
router.get('/trade-stats', auth, requireRole('admin'), (req, res) => {
  // 今日交易量
  const today = new Date().toISOString().split('T')[0];
  const todayStats = db.queryOne(`
    SELECT COUNT(*) as count, COALESCE(SUM(margin),0) as volume, COALESCE(SUM(fee),0) as fees
    FROM orders WHERE date(created_at) = ?
  `, [today]);

  // 多空比例
  const longCount = db.queryOne("SELECT COUNT(*) as count FROM positions WHERE status = 'open' AND direction = 'long'").count;
  const shortCount = db.queryOne("SELECT COUNT(*) as count FROM positions WHERE status = 'open' AND direction = 'short'").count;

  // 杠杆分布
  const leverageDist = db.queryAll(`
    SELECT leverage, COUNT(*) as count, SUM(margin) as total_margin
    FROM positions WHERE status = 'open' GROUP BY leverage ORDER BY leverage
  `);

  // 异常交易（大额单笔）
  const bigOrders = db.queryAll(`
    SELECT o.*, u.nickname as user_name, m.name as merchant_name
    FROM orders o
    JOIN users u ON o.user_id = u.id
    JOIN merchants m ON o.merchant_id = m.id
    WHERE o.margin >= 5000
    ORDER BY o.margin DESC LIMIT 10
  `);

  res.json({
    code: 0,
    data: {
      today: { count: todayStats.count, volume: parseFloat(todayStats.volume), fees: parseFloat(todayStats.fees) },
      longShort: { long: longCount, short: shortCount },
      leverageDist,
      bigOrders
    }
  });
});

// ============ 操作日志 ============
router.get('/logs', auth, requireRole('admin'), (req, res) => {
  const { action, page = 1, pageSize = 50 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = `
    SELECT l.*, u.nickname as admin_name FROM admin_logs l
    JOIN users u ON l.admin_id = u.id WHERE 1=1
  `;
  const params = [];
  if (action) { sql += ' AND l.action = ?'; params.push(action); }
  sql += ' ORDER BY l.created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(pageSize), Number(offset));

  const logs = db.queryAll(sql, params);
  const total = db.queryOne('SELECT COUNT(*) as count FROM admin_logs').count;

  res.json({ code: 0, data: { list: logs, total, page: Number(page), pageSize: Number(pageSize) } });
});

// ============ 价格测试 ============

// 价格测试：模拟推送压力
router.post('/test/pressure', auth, requireRole('admin'), (req, res) => {
  const { merchant_id, pressure, type } = req.body;
  if (!merchant_id) return res.status(400).json({ code: 400, msg: '缺少商家ID' });

  console.log('[TEST] pushPricePressure 是否存在:', typeof global.pushPricePressure);
  if (global.pushPricePressure) {
    const p = parseFloat(pressure) || 0;
    global.pushPricePressure(merchant_id, p);

    // 记录日志
    db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, 'test_pressure', 'merchant', ?, ?)`,
      [req.user.id, merchant_id, JSON.stringify({ pressure: p, type: type || 'manual' })]);

    return res.json({ code: 0, msg: '压力已推送: ' + p, data: { merchant_id, pressure: p } });
  }
  res.status(500).json({ code: 500, msg: '价格引擎未就绪' });
});

// ============ 邀请码管理 ============

// 生成邀请码（批量）
router.post('/invite-codes/generate', auth, requireRole('admin'), (req, res) => {
  const { count = 10, expires_in = 1 } = req.body;

  // 参数校验
  if (![1, 10, 20, 50].includes(count)) {
    return res.status(400).json({ code: 400, msg: '数量只能是 1/10/20/50' });
  }
  if (![1, 3, 7].includes(expires_in)) {
    return res.status(400).json({ code: 400, msg: '有效期只能是 1/3/7 天' });
  }

  const { v4: uuidv4 } = require('uuid');
  const batchId = 'batch-' + Date.now();
  const expiresAt = new Date(Date.now() + expires_in * 86400000).toISOString();

  // 可用字符：排除易混淆的 0/O/1/I/L
  const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const generated = [];

  for (let i = 0; i < count; i++) {
    const id = uuidv4();
    let code;
    let attempts = 0;
    do {
      code = '';
      for (let j = 0; j < 6; j++) {
        code += CHARS[Math.floor(Math.random() * CHARS.length)];
      }
      attempts++;
      if (attempts > 100) return res.status(500).json({ code: 500, msg: '邀请码生成冲突，请重试' });
    } while (db.queryOne('SELECT id FROM invite_codes WHERE code = ?', [code]));

    db.run(
      `INSERT INTO invite_codes (id, code, status, max_uses, used_count, expires_at, created_by, batch_id)
       VALUES (?, ?, 'active', 1, 0, ?, ?, ?)`,
      [id, code, expiresAt, req.user.id, batchId]
    );
    generated.push({ id, code, expires_at: expiresAt });
  }

  // 记录操作日志
  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, 'generate_invite_codes', 'invite_code', ?, ?)`,
    [req.user.id, batchId, JSON.stringify({ count, expires_in, batchId })]);

  res.json({ code: 0, msg: `已生成 ${count} 个邀请码`, data: { codes: generated, batch_id: batchId } });
});

// 邀请码列表
router.get('/invite-codes', auth, requireRole('admin'), (req, res) => {
  const { status, batch_id, page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = 'SELECT ic.*, u.nickname as used_by_name FROM invite_codes ic LEFT JOIN users u ON ic.used_by = u.id WHERE 1=1';
  const params = [];
  if (status) { sql += ' AND ic.status = ?'; params.push(status); }
  if (batch_id) { sql += ' AND ic.batch_id = ?'; params.push(batch_id); }
  sql += ' ORDER BY ic.created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(pageSize), Number(offset));

  const codes = db.queryAll(sql, params);

  let countSql = 'SELECT COUNT(*) as count FROM invite_codes WHERE 1=1';
  const countParams = [];
  if (status) { countSql += ' AND status = ?'; countParams.push(status); }
  if (batch_id) { countSql += ' AND batch_id = ?'; countParams.push(batch_id); }
  const total = db.queryOne(countSql, countParams).count;

  // 统计概览
  const stats = {
    active: db.queryOne("SELECT COUNT(*) as count FROM invite_codes WHERE status = 'active'").count,
    used: db.queryOne("SELECT COUNT(*) as count FROM invite_codes WHERE status = 'used'").count,
    expired: db.queryOne("SELECT COUNT(*) as count FROM invite_codes WHERE status = 'expired'").count,
  };

  res.json({ code: 0, data: { list: codes, total, page: Number(page), pageSize: Number(pageSize), stats } });
});

// 作废单个邀请码
router.delete('/invite-codes/:id', auth, requireRole('admin'), (req, res) => {
  const code = db.queryOne('SELECT * FROM invite_codes WHERE id = ?', [req.params.id]);
  if (!code) return res.status(404).json({ code: 404, msg: '邀请码不存在' });
  if (code.status === 'used') return res.status(400).json({ code: 400, msg: '已使用的邀请码不能作废' });

  db.run("UPDATE invite_codes SET status = 'expired' WHERE id = ?", [req.params.id]);

  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, 'revoke_invite_code', 'invite_code', ?, ?)`,
    [req.user.id, req.params.id, JSON.stringify({ code: code.code, oldStatus: code.status })]);

  res.json({ code: 0, msg: '邀请码已作废' });
});

// 批量过期（手动触发）
router.post('/invite-codes/expire', auth, requireRole('admin'), (req, res) => {
  const result = db.run(
    "UPDATE invite_codes SET status = 'expired' WHERE status = 'active' AND expires_at < datetime('now')"
  );
  res.json({ code: 0, msg: `已过期 ${result.changes} 个邀请码`, data: { expired: result.changes } });
});

module.exports = router;
