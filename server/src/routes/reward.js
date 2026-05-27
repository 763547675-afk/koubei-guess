/**
 * 口碑竞猜游戏 - 奖励路由
 * 签到 / 任务 / 抽奖 / 兑换券 / 排行
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/init');
const config = require('../config/default');
const { auth, requireRole } = require('../middleware/auth');
const jwt = require('jsonwebtoken');

const router = express.Router();

// 每日签到
router.post('/checkin', auth, (req, res) => {
  const user = db.queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
  const today = new Date().toISOString().split('T')[0];

  if (user.last_checkin === today) {
    return res.status(400).json({ code: 400, msg: '今天已签到' });
  }

  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  const newStreak = (user.last_checkin === yesterday) ? user.streak + 1 : 1;
  const chips = config.game.dailyCheckin.chips + (newStreak > 1 ? config.game.dailyCheckin.streakBonus * (newStreak - 1) : 0);

  const result = db.transaction(() => {
    const newChips = user.chips + chips;
    db.run('UPDATE users SET chips = ?, streak = ?, last_checkin = ?, xp = xp + 2 WHERE id = ?',
      [newChips, newStreak, today, req.user.id]);

    db.run(`INSERT INTO chip_logs (user_id, amount, type, reference_id, balance_after) VALUES (?, ?, 'checkin', ?, ?)`,
      [req.user.id, chips, 'checkin-' + today, newChips]);

    return { chips, newStreak, newChips };
  });

  res.json({
    code: 0,
    msg: `签到成功！连续${result.newStreak}天`,
    data: { chips_earned: result.chips, streak: result.newStreak, chips_balance: parseFloat(Math.max(result.newChips, 0).toFixed(2)) }
  });
});

// 任务列表
router.get('/tasks', auth, (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  // 查询今天已领取的任务
  const claimed = db.queryAll(
    "SELECT task_key FROM task_claims WHERE user_id = ? AND claim_date = ?",
    [req.user.id, today]
  );
  const claimedKeys = new Set(claimed.map(r => r.task_key));

  const tasks = Object.entries(config.game.tasks).map(([key, val]) => ({
    key, ...val, completed: claimedKeys.has(key)
  }));
  res.json({ code: 0, data: tasks });
});

// 领取任务奖励
router.post('/tasks/:taskKey/claim', auth, (req, res) => {
  const task = config.game.tasks[req.params.taskKey];
  if (!task) return res.status(400).json({ code: 400, msg: '任务不存在' });

  const today = new Date().toISOString().split('T')[0];
  // 检查今天是否已领取
  const existing = db.queryOne(
    "SELECT id FROM task_claims WHERE user_id = ? AND task_key = ? AND claim_date = ?",
    [req.user.id, req.params.taskKey, today]
  );
  if (existing) {
    return res.status(400).json({ code: 400, msg: '今日已领取该任务奖励' });
  }

  // 验证任务完成条件
  const taskKey = req.params.taskKey;
  const userId = req.user.id;
  let isCompleted = false;

  switch (taskKey) {
    case 'trade':
      const tradeCount = db.queryOne(
        "SELECT COUNT(*) as cnt FROM orders WHERE user_id = ? AND status = 'closed'",
        [userId]
      );
      isCompleted = tradeCount && tradeCount.cnt > 0;
      break;
    case 'review':
      const reviewCount = db.queryOne(
        "SELECT COUNT(*) as cnt FROM reviews WHERE user_id = ?",
        [userId]
      );
      isCompleted = reviewCount && reviewCount.cnt > 0;
      break;
    case 'checkin':
      const userCheckin = db.queryOne(
        "SELECT last_checkin FROM users WHERE id = ?", [userId]
      );
      isCompleted = userCheckin && userCheckin.last_checkin === new Date().toISOString().split('T')[0];
      break;
    case 'create':
      const merchantCount = db.queryOne(
        "SELECT COUNT(*) as cnt FROM merchants WHERE owner_id = ?", [userId]
      );
      isCompleted = merchantCount && merchantCount.cnt > 0;
      break;
    case 'invite':
      isCompleted = true;
      break;
    default:
      return res.status(400).json({ code: 400, msg: '未知任务' });
  }

  if (!isCompleted) {
    return res.status(400).json({ code: 400, msg: '任务未完成，无法领取' });
  }

  const user = db.queryOne('SELECT chips, xp FROM users WHERE id = ?', [req.user.id]);
  const result = db.transaction(() => {
    const newChips = user.chips + task.chips;
    const newXp = user.xp + task.xp;
    db.run('UPDATE users SET chips = ?, xp = ? WHERE id = ?', [newChips, newXp, req.user.id]);
    db.run(`INSERT INTO chip_logs (user_id, amount, type, reference_id, balance_after) VALUES (?, ?, 'task', ?, ?)`,
      [req.user.id, task.chips, req.params.taskKey, newChips]);
    // 记录领取
    db.run('INSERT INTO task_claims (user_id, task_key, claim_date) VALUES (?, ?, ?)', [req.user.id, req.params.taskKey, today]);
    return { newChips, newXp };
  });

  res.json({
    code: 0,
    msg: `领取成功：+${task.chips}筹码 +${task.xp}XP`,
    data: { chips_earned: task.chips, xp_earned: task.xp, chips_balance: parseFloat(Math.max(result.newChips, 0).toFixed(2)), xp: result.newXp }
  });
});

// 抽奖
router.post('/draw', auth, requireRole('player'), (req, res) => {
  const { merchant_id, tier } = req.body;
  if (!merchant_id || !tier) return res.status(400).json({ code: 400, msg: '参数不完整' });

  // 查询该等级下的所有奖品
  const allPrizes = db.queryAll(`SELECT * FROM prize_pools WHERE merchant_id = ? AND tier = ? AND is_active = 1`, [merchant_id, tier]);
  if (allPrizes.length === 0) return res.status(400).json({ code: 400, msg: '奖池不存在或已关闭' });

  const chipCost = allPrizes[0].chip_cost;

  const user = db.queryOne('SELECT chips FROM users WHERE id = ?', [req.user.id]);
  if (user.chips < chipCost) return res.status(400).json({ code: 400, msg: '金豆不足' });

  // ===== 每日抽奖上限检查 =====
  const merchant = db.queryOne('SELECT id, daily_redeem_limit, daily_total_limit FROM merchants WHERE id = ? AND status = ?', [merchant_id, 'approved']);
  if (merchant) {
    const today = new Date().toLocaleDateString('sv');
    // 1. 用户今日抽奖次数
    if (merchant.daily_redeem_limit > 0) {
      const userCount = db.queryOne(
        "SELECT COUNT(*) as cnt FROM coupons WHERE merchant_id = ? AND user_id = ? AND created_at >= ?",
        [merchant_id, req.user.id, today]
      );
      if (userCount && userCount.cnt >= merchant.daily_redeem_limit) {
        return res.status(400).json({ code: 400, msg: `今日您在本店抽奖次数已用完（${merchant.daily_redeem_limit}次/天）` });
      }
    }
    // 2. 商家今日总发放奖品数
    if (merchant.daily_total_limit > 0) {
      const totalCount = db.queryOne(
        "SELECT COUNT(*) as cnt FROM coupons WHERE merchant_id = ? AND created_at >= ?",
        [merchant_id, today]
      );
      if (totalCount && totalCount.cnt >= merchant.daily_total_limit) {
        return res.status(400).json({ code: 400, msg: `本店今日奖品已被抽完（共${merchant.daily_total_limit}份），明天再来！` });
      }
    }
  }
  // ===== 上限检查结束 =====

  // 统一模式：从奖池中随机取一个，必中
  const idx = Math.floor(Math.random() * allPrizes.length);
  const winPrize = allPrizes[idx];

  const result = db.transaction(() => {
    const newChips = user.chips - chipCost;
    db.run('UPDATE users SET chips = ? WHERE id = ?', [newChips, req.user.id]);
    db.run(`INSERT INTO chip_logs (user_id, amount, type, reference_id, balance_after) VALUES (?, ?, 'prize', ?, ?)`,
      [req.user.id, -chipCost, winPrize.id, newChips]);

    const couponId = uuidv4();
    const code = 'KP' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 6).toUpperCase();
    const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
    db.run(`INSERT INTO coupons (id, user_id, merchant_id, prize_pool_id, code, prize_name, discount_rate, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [couponId, req.user.id, merchant_id, winPrize.id, code, winPrize.prize_name, winPrize.discount_rate, expiresAt]);

    const coupon = { id: couponId, code, prize_name: winPrize.prize_name, discount_rate: winPrize.discount_rate, expires_at: expiresAt };
    return { newChips, coupon };
  });

  res.json({
    code: 0,
    msg: '🎉 恭喜中奖！获得「' + result.coupon.prize_name + '」',
    data: {
      is_win: true,
      prize_index: idx,           // 中奖奖品在奖池中的索引，前端用来定位轮盘停止位置
      prize_total: allPrizes.length, // 奖品总数
      chip_cost: chipCost,
      chips_balance: parseFloat(Math.max(result.newChips, 0).toFixed(2)),
      coupon: result.coupon
    }
  });
});

// 我的兑换券
router.get('/coupons', auth, (req, res) => {
  const coupons = db.queryAll(`
    SELECT c.*, m.name as merchant_name FROM coupons c
    JOIN merchants m ON c.merchant_id = m.id
    WHERE c.user_id = ? ORDER BY c.created_at DESC
  `, [req.user.id]);
  res.json({ code: 0, data: coupons });
});

// 玩家申请核销：生成6位核销码，状态改为"待核销"
router.post('/redeem', auth, (req, res) => {
  // 兼容两种参数名：coupon_id 或 code
  let couponId = req.body.coupon_id || req.body.code;
  if (!couponId) {
    console.error('[redeem] 缺少 coupon_id/code, body:', req.body);
    return res.status(400).json({ code: 400, msg: '兑换券ID不能为空' });
  }

  // 优先按 id 查询，若没有则按 code 查询
  let coupon = db.queryOne('SELECT * FROM coupons WHERE id = ?', [couponId]);
  if (!coupon) {
    coupon = db.queryOne('SELECT * FROM coupons WHERE code = ?', [couponId]);
  }
  if (!coupon) return res.status(404).json({ code: 404, msg: '兑换券不存在' });

  if (coupon.user_id !== req.user.id) return res.status(403).json({ code: 403, msg: '这不是你的兑换券' });
  if (coupon.status === 'used') return res.status(400).json({ code: 400, msg: '此兑换券已被核销' });
  if (coupon.status === 'expired') return res.status(400).json({ code: 400, msg: '此兑换券已过期' });
  if (coupon.status === 'pending_verify') return res.status(400).json({ code: 400, msg: '此兑换券已申请核销，请出示核销码给商家' });

  // 生成6位数字核销码
  const redeemCode = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  db.run("UPDATE coupons SET status = 'pending_verify', redeem_code = ?, redeem_code_expires_at = ? WHERE id = ?",
    [redeemCode, expiresAt, coupon.id]);

  res.json({
    code: 0,
    msg: '核销码已生成，请出示给商家',
    data: {
      redeem_code: redeemCode,
      expires_at: expiresAt,
      prize_name: coupon.prize_name,
      merchant_id: coupon.merchant_id
    }
  });
});

// 商家核销验证：输入6位核销码
router.post('/verify', auth, requireRole('merchant'), (req, res) => {
  const { redeem_code } = req.body;
  if (!redeem_code) return res.status(400).json({ code: 400, msg: '核销码不能为空' });

  const coupon = db.queryOne('SELECT c.*, u.nickname as user_name FROM coupons c JOIN users u ON c.user_id = u.id WHERE c.redeem_code = ?', [redeem_code]);
  if (!coupon) return res.status(404).json({ code: 404, msg: '核销码无效' });
  if (coupon.status === 'used') return res.status(400).json({ code: 400, msg: '此兑换券已被核销' });
  if (coupon.status === 'expired') return res.status(400).json({ code: 400, msg: '此兑换券已过期' });
  if (coupon.status !== 'pending_verify') return res.status(400).json({ code: 400, msg: '此兑换券未申请核销' });

  // 检查核销码是否过期
  const now = new Date().toISOString();
  if (coupon.redeem_code_expires_at && now > coupon.redeem_code_expires_at) {
    // 核销码过期，恢复兑换券为可用
    db.run("UPDATE coupons SET status = 'unused', redeem_code = NULL, redeem_code_expires_at = NULL WHERE id = ?", [coupon.id]);
    return res.status(400).json({ code: 400, msg: '核销码已过期，请让玩家重新申请' });
  }

  // 核销成功
  db.run("UPDATE coupons SET status = 'used', used_at = datetime('now'), redeem_code = NULL, redeem_code_expires_at = NULL WHERE id = ?", [coupon.id]);

  // 记录操作日志
  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, ?, ?, ?)`,
    [req.user.id, 'coupon_verify', 'coupon', coupon.code, JSON.stringify({ couponId: coupon.id, prizeName: coupon.prize_name, userName: coupon.user_name })]);

  res.json({
    code: 0,
    msg: '核销成功',
    data: { prize_name: coupon.prize_name, user_name: coupon.user_name, code: coupon.code }
  });
});

// 排行榜
router.get('/ranking', (req, res) => {
  const { type = 'chips', limit = 50 } = req.query;
  let orderBy = 'chips DESC';
  if (type === 'xp') orderBy = 'xp DESC';
  if (type === 'level') orderBy = 'level DESC, xp DESC';

  const ranking = db.queryAll(`
    SELECT id, nickname, avatar, level, xp, chips FROM users WHERE role = 'player' ORDER BY ${orderBy} LIMIT ?
  `, [Number(limit)]);

  let myRank = null;
  if (req.headers.authorization) {
    try {
      const decoded = jwt.verify(req.headers.authorization.replace('Bearer ', ''), config.jwtSecret);
      const r = db.queryOne(`SELECT COUNT(*) + 1 as rank FROM users WHERE role = 'player' AND chips > (SELECT chips FROM users WHERE id = ?)`, [decoded.id]);
      myRank = r?.rank || null;
    } catch (e) { /* 未登录 */ }
  }

  res.json({ code: 0, data: { ranking, my_rank: myRank } });
});

module.exports = router;
