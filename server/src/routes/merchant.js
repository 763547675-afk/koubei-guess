/**
 * 口碑竞猜游戏 - 商家路由
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/init');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

// 我的商家（需登录）
router.get('/mine', auth, requireRole('merchant'), (req, res) => {
  const merchants = db.queryAll(
    `SELECT m.*, (m.reputation - 100) / 100 * 100 as change FROM merchants m WHERE m.owner_id = ? ORDER BY m.created_at DESC`,
    [req.user.id]
  );
  res.json({ code: 0, data: { list: merchants } });
});

// 商家列表（公开）
router.get('/list', (req, res) => {
  const { category, keyword, page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = `SELECT id, name, category, description, address, cover_image, reputation, popularity, total_volume, is_verified, status FROM merchants WHERE status IN ('approved', 'pending')`;
  const params = [];

  if (category && category !== '全部') {
    sql += ` AND category = ?`;
    params.push(category);
  }
  if (keyword) {
    sql += ` AND (name LIKE ? OR description LIKE ?)`;
    params.push(`%${keyword}%`, `%${keyword}%`);
  }

  sql += ` ORDER BY popularity DESC, reputation DESC LIMIT ? OFFSET ?`;
  params.push(Number(pageSize), Number(offset));

  const merchants = db.queryAll(sql, params);
  const result = merchants.map(m => ({
    ...m, change: parseFloat(((m.reputation - 100) / 100 * 100).toFixed(2))
  }));

  res.json({ code: 0, data: { list: result, page: Number(page), pageSize: Number(pageSize) } });
});

// 商家详情
router.get('/:id', (req, res) => {
  const merchant = db.queryOne(`SELECT * FROM merchants WHERE id = ?`, [req.params.id]);
  if (!merchant) {
    return res.status(404).json({ code: 404, msg: '商家不存在' });
  }

  const prizes = db.queryAll(`
    SELECT id, tier, chip_cost, prize_name, prize_desc, discount_rate, probability, draw_mode, is_active
    FROM prize_pools WHERE merchant_id = ? AND is_active = 1 ORDER BY chip_cost ASC, sort_order ASC
  `, [req.params.id]);

  const reviews = db.queryAll(`
    SELECT r.id, r.rating, r.content, r.likes, r.created_at, u.nickname, u.avatar
    FROM reviews r JOIN users u ON r.user_id = u.id
    WHERE r.merchant_id = ? ORDER BY r.created_at DESC LIMIT 10
  `, [req.params.id]);

  res.json({
    code: 0,
    data: {
      ...merchant,
      change: parseFloat(((merchant.reputation - 100) / 100 * 100).toFixed(2)),
      images: JSON.parse(merchant.images || '[]'),
      prizes, reviews
    }
  });
});

// 获取商家奖池（公开，不返回概率）
router.get('/:id/prizes', (req, res) => {
  const merchant = db.queryOne('SELECT id, status FROM merchants WHERE id = ? AND status IN (?, ?)', [req.params.id, 'approved', 'pending']);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  // 审核中的商家不返回奖品概率详情
  const prizes = db.queryAll(
    'SELECT id, tier, chip_cost, prize_name, prize_desc, discount_rate, draw_mode, is_active FROM prize_pools WHERE merchant_id = ? AND is_active = 1 ORDER BY chip_cost ASC',
    [req.params.id]
  );
  res.json({ code: 0, data: { prizes } });
});

// 创建商家（玩家和商家均可创建）
router.post('/create', auth, (req, res) => {
  const { name, category = '美食', description = '', address = '', phone = '' } = req.body;
  if (!name || name.trim().length < 2) return res.status(400).json({ code: 400, msg: '商家名称至少2个字' });

  // 检查是否已存在同名商家
  const existing = db.queryOne("SELECT id FROM merchants WHERE name = ? AND owner_id = ?", [name.trim(), req.user.id]);
  if (existing) return res.status(400).json({ code: 400, msg: '你已创建过同名商家' });

  const id = uuidv4();
  const isVerified = req.user.role === 'admin'; // 只有管理员创建的才自动认证
  db.run(`INSERT INTO merchants (id, owner_id, name, category, description, address, phone, status, is_verified, reputation) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    [id, req.user.id, name.trim(), category, description, address, phone, isVerified ? 1 : 0, 100]);

  res.json({ code: 0, msg: isVerified ? '商家创建成功（已认证），等待平台审核' : '商家创建成功，等待平台审核', data: { id, verified: !!isVerified, status: 'pending' } });
});

// 更新商家信息
router.put('/:id', auth, requireRole('merchant'), (req, res) => {
  const merchant = db.queryOne('SELECT * FROM merchants WHERE id = ? AND owner_id = ?', [req.params.id, req.user.id]);
  if (!merchant) return res.status(403).json({ code: 403, msg: '无权操作此商家' });

  const { name, description, address, phone, images, cover_image } = req.body;
  const updates = [];
  const params = [];

  if (name) { updates.push('name = ?'); params.push(name); }
  if (description !== undefined) { updates.push('description = ?'); params.push(description); }
  if (address !== undefined) { updates.push('address = ?'); params.push(address); }
  if (phone !== undefined) { updates.push('phone = ?'); params.push(phone); }
  if (images) { updates.push('images = ?'); params.push(JSON.stringify(images)); }
  if (cover_image) { updates.push('cover_image = ?'); params.push(cover_image); }

  if (updates.length === 0) return res.status(400).json({ code: 400, msg: '没有要更新的内容' });

  updates.push("updated_at = datetime('now')");
  params.push(req.params.id);

  db.run(`UPDATE merchants SET ${updates.join(', ')} WHERE id = ?`, params);
  res.json({ code: 0, msg: '更新成功' });
});

// 配置奖池
router.post('/:id/prizes', auth, requireRole('merchant'), (req, res) => {
  const merchant = db.queryOne('SELECT * FROM merchants WHERE id = ? AND owner_id = ?', [req.params.id, req.user.id]);
  if (!merchant) return res.status(403).json({ code: 403, msg: '无权操作此商家' });

  const { tier, chip_cost, prize_name, prize_desc, discount_rate, probability, draw_mode, is_active } = req.body;
  if (!tier || !chip_cost || !prize_name) return res.status(400).json({ code: 400, msg: '参数不完整' });

  // 如果设置了 draw_mode=guaranteed，检查同一 tier 下已有奖品的 draw_mode 是否一致
  const mode = draw_mode || 'probability';
  const existingPrizes = db.queryAll('SELECT draw_mode FROM prize_pools WHERE merchant_id = ? AND tier = ? AND is_active = 1', [req.params.id, tier]);
  if (existingPrizes.length > 0 && existingPrizes[0].draw_mode !== mode) {
    return res.status(400).json({ code: 400, msg: '同一等级池的抽奖模式必须一致，当前为' + (existingPrizes[0].draw_mode === 'guaranteed' ? '保底模式' : '概率模式') });
  }

  const id = uuidv4();
  db.run(`INSERT INTO prize_pools (id, merchant_id, tier, chip_cost, prize_name, prize_desc, discount_rate, probability, draw_mode, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, req.params.id, tier, chip_cost, prize_name, prize_desc || '', discount_rate || null, probability || 0.5, mode, is_active !== undefined ? (is_active ? 1 : 0) : 1]);

  res.json({ code: 0, msg: '奖池配置成功', data: { id } });
});

// 修改奖池
router.put('/:id/prizes/:prizeId', auth, requireRole('merchant'), (req, res) => {
  const merchant = db.queryOne('SELECT * FROM merchants WHERE id = ? AND owner_id = ?', [req.params.id, req.user.id]);
  if (!merchant) return res.status(403).json({ code: 403, msg: '无权操作此商家' });

  const { chip_cost, prize_name, prize_desc, discount_rate, probability, draw_mode, is_active } = req.body;

  // 如果修改了 draw_mode，校验同一 tier 下的模式一致性
  if (draw_mode) {
    const currentPrize = db.queryOne('SELECT tier FROM prize_pools WHERE id = ? AND merchant_id = ?', [req.params.prizeId, req.params.id]);
    if (currentPrize) {
      const existingPrizes = db.queryAll('SELECT id, draw_mode FROM prize_pools WHERE merchant_id = ? AND tier = ? AND is_active = 1 AND id != ?', [req.params.id, currentPrize.tier, req.params.prizeId]);
      if (existingPrizes.length > 0 && existingPrizes[0].draw_mode !== draw_mode) {
        return res.status(400).json({ code: 400, msg: '同一等级池的抽奖模式必须一致，当前为' + (existingPrizes[0].draw_mode === 'guaranteed' ? '保底模式' : '概率模式') });
      }
    }
  }

  const updates = [];
  const params = [];

  if (chip_cost !== undefined) { updates.push('chip_cost = ?'); params.push(chip_cost); }
  if (prize_name !== undefined) { updates.push('prize_name = ?'); params.push(prize_name); }
  if (prize_desc !== undefined) { updates.push('prize_desc = ?'); params.push(prize_desc); }
  if (discount_rate !== undefined) { updates.push('discount_rate = ?'); params.push(discount_rate); }
  if (probability !== undefined) { updates.push('probability = ?'); params.push(probability); }
  if (draw_mode !== undefined) { updates.push('draw_mode = ?'); params.push(draw_mode); }
  if (is_active !== undefined) { updates.push('is_active = ?'); params.push(is_active ? 1 : 0); }

  if (updates.length === 0) return res.status(400).json({ code: 400, msg: '没有要更新的内容' });
  params.push(req.params.prizeId, req.params.id);

  db.run(`UPDATE prize_pools SET ${updates.join(', ')} WHERE id = ? AND merchant_id = ?`, params);
  res.json({ code: 0, msg: '奖池更新成功' });
});

// 删除奖池
router.delete('/:id/prizes/:prizeId', auth, requireRole('merchant'), (req, res) => {
  const merchant = db.queryOne('SELECT * FROM merchants WHERE id = ? AND owner_id = ?', [req.params.id, req.user.id]);
  if (!merchant) return res.status(403).json({ code: 403, msg: '无权操作此商家' });

  db.run('DELETE FROM prize_pools WHERE id = ? AND merchant_id = ?', [req.params.prizeId, req.params.id]);
  res.json({ code: 0, msg: '奖池已删除' });
});

// 核销兑换券
router.post('/:id/redeem', auth, requireRole('merchant'), (req, res) => {
  const { redeem_code } = req.body;
  if (!redeem_code) return res.status(400).json({ code: 400, msg: '核销码不能为空' });

  const coupon = db.queryOne('SELECT c.*, u.nickname as user_name FROM coupons c JOIN users u ON c.user_id = u.id WHERE c.redeem_code = ?', [redeem_code]);
  if (!coupon) return res.status(404).json({ code: 404, msg: '核销码无效' });
  if (coupon.merchant_id !== req.params.id) return res.status(403).json({ code: 403, msg: '此兑换券不属于当前商家' });
  if (coupon.status === 'used') return res.status(400).json({ code: 400, msg: '此兑换券已被核销' });
  if (coupon.status === 'expired') return res.status(400).json({ code: 400, msg: '此兑换券已过期' });
  if (coupon.status !== 'pending_verify') return res.status(400).json({ code: 400, msg: '此兑换券未申请核销，请让玩家先点"使用"' });

  // 检查核销码是否过期
  const now = new Date().toISOString();
  if (coupon.redeem_code_expires_at && now > coupon.redeem_code_expires_at) {
    db.run("UPDATE coupons SET status = 'unused', redeem_code = NULL, redeem_code_expires_at = NULL WHERE id = ?", [coupon.id]);
    return res.status(400).json({ code: 400, msg: '核销码已过期，请让玩家重新申请' });
  }

  // ===== 商家兑换上限检查 =====
  const merchant = db.queryOne('SELECT id, daily_redeem_limit, daily_total_limit FROM merchants WHERE id = ?', [req.params.id]);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  const today = new Date().toLocaleDateString('sv'); // 本地日期，避免UTC时区bug

  // 1. 每用户每日上限
  if (merchant.daily_redeem_limit > 0) {
    const userTodayCount = db.queryOne(
      `SELECT COUNT(*) as cnt FROM coupons 
       WHERE merchant_id = ? AND used_by = ? AND used_at >= ? AND status = 'used'`,
      [req.params.id, coupon.user_id, today]
    );
    if (userTodayCount.cnt >= merchant.daily_redeem_limit) {
      return res.json({ 
        code: 1, 
        msg: `您今日在本店兑换次数已用完（${merchant.daily_redeem_limit}次/天），明天再来吧！` 
      });
    }
  }

  // 2. 每日奖品总上限
  if (merchant.daily_total_limit > 0) {
    const totalTodayCount = db.queryOne(
      `SELECT COUNT(*) as cnt FROM coupons 
       WHERE merchant_id = ? AND used_at >= ? AND status = 'used'`,
      [req.params.id, today]
    );
    if (totalTodayCount.cnt >= merchant.daily_total_limit) {
      return res.json({ 
        code: 1, 
        msg: `本店今日奖品已全部兑完（共${merchant.daily_total_limit}份），明天再来吧！` 
      });
    }
  }
  // ===== 上限检查结束 =====

  db.run("UPDATE coupons SET status = 'used', used_at = datetime('now'), redeem_code = NULL, redeem_code_expires_at = NULL WHERE id = ?", [coupon.id]);

  // 记录操作日志
  db.run(`INSERT INTO admin_logs (admin_id, action, target_type, target_id, detail) VALUES (?, ?, ?, ?, ?)`,
    [req.user.id, 'coupon_redeem', 'coupon', coupon.code, JSON.stringify({ couponId: coupon.id, prizeName: coupon.prize_name, userName: coupon.user_name })]);

  res.json({ code: 0, msg: '核销成功', data: { prize_name: coupon.prize_name, user_name: coupon.user_name } });
});

// 获取兑换券列表
router.get('/:id/coupons', auth, requireRole('merchant'), (req, res) => {
  const { status, page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  let sql = 'SELECT c.*, u.nickname as user_name FROM coupons c JOIN users u ON c.user_id = u.id WHERE c.merchant_id = ?';
  const params = [req.params.id];

  if (status) { sql += ' AND c.status = ?'; params.push(status); }
  sql += ' ORDER BY c.created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(pageSize), Number(offset));

  const coupons = db.queryAll(sql, params);
  const total = db.queryOne('SELECT COUNT(*) as count FROM coupons WHERE merchant_id = ?', [req.params.id]).count;

  res.json({ code: 0, data: { list: coupons, total, page: Number(page), pageSize: Number(pageSize) } });
});

// 提交评价
router.post('/:id/reviews', auth, (req, res) => {
  const { rating, content } = req.body;
  if (!rating || rating < 1 || rating > 5) return res.status(400).json({ code: 400, msg: '请选择1-5星评分' });

  const merchant = db.queryOne('SELECT id, status FROM merchants WHERE id = ? AND status IN (?, ?)', [req.params.id, 'approved', 'pending']);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  // 审核中的商家不允许评价
  if (merchant.status === 'pending') return res.status(400).json({ code: 400, msg: '该商家正在审核中，暂不可评价' });

  const id = uuidv4();
  db.run(`INSERT INTO reviews (id, user_id, merchant_id, rating, content) VALUES (?, ?, ?, ?, ?)`,
    [id, req.user.id, req.params.id, rating, content || '']);

  // 评价获得5xp
  db.run('UPDATE users SET xp = xp + 5 WHERE id = ?', [req.user.id]);

  // 推送价格压力：好评(4-5星)→涨，差评(1-2星)→跌，3星→无压力
  const cfg = require('../config/default').priceEngine;
  if (rating >= 4 && global.pushPricePressure) {
    global.pushPricePressure(req.params.id, (rating - 3) * cfg.reviewPressurePerStar);
  } else if (rating <= 2 && global.pushPricePressure) {
    global.pushPricePressure(req.params.id, (rating - 3) * cfg.reviewPressurePerStar);
  }

  const review = db.queryOne(`
    SELECT r.id, r.rating, r.content, r.likes, r.created_at, u.nickname, u.avatar
    FROM reviews r JOIN users u ON r.user_id = u.id WHERE r.id = ?
  `, [id]);

  res.json({ code: 0, msg: '评价成功', data: review });
});

// 获取商家评价列表
router.get('/:id/reviews', (req, res) => {
  const { page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  const reviews = db.queryAll(`
    SELECT r.id, r.rating, r.content, r.likes, r.created_at, u.nickname, u.avatar
    FROM reviews r JOIN users u ON r.user_id = u.id
    WHERE r.merchant_id = ? ORDER BY r.created_at DESC LIMIT ? OFFSET ?
  `, [req.params.id, Number(pageSize), Number(offset)]);

  const total = db.queryOne('SELECT COUNT(*) as count FROM reviews WHERE merchant_id = ?', [req.params.id]).count;

  res.json({ code: 0, data: { list: reviews, total, page: Number(page), pageSize: Number(pageSize) } });
});

// 查询某商家今日兑换剩余（玩家调用）
router.get('/:id/redeem-remaining', auth, (req, res) => {
  try {
    const merchant = db.queryOne(
      'SELECT id, daily_redeem_limit, daily_total_limit FROM merchants WHERE id = ? AND status = ?',
      [req.params.id, 'approved']
    );
    if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

    const today = new Date().toLocaleDateString('sv');
    const result = {
      perUserLimit: merchant.daily_redeem_limit || 0,
      totalLimit: merchant.daily_total_limit || 0,
      userUsedToday: 0,
      totalUsedToday: 0,
    };

    if (merchant.daily_redeem_limit > 0) {
      const userCount = db.queryOne(
        `SELECT COUNT(*) as cnt FROM coupons WHERE merchant_id = ? AND user_id = ? AND created_at >= ?`,
        [req.params.id, req.user.id, today]
      );
      result.userUsedToday = userCount?.cnt || 0;
    }

    if (merchant.daily_total_limit > 0) {
      const totalCount = db.queryOne(
        `SELECT COUNT(*) as cnt FROM coupons WHERE merchant_id = ? AND created_at >= ?`,
        [req.params.id, today]
      );
      result.totalUsedToday = totalCount?.cnt || 0;
    }

    res.json({ code: 0, data: result });
  } catch(e) {
    console.error('[redeem-remaining] 错误:', e.message);
    res.json({ code: 0, data: { perUserLimit: 0, totalLimit: 0, userUsedToday: 0, totalUsedToday: 0 } });
  }
});

// 更新商家兑换上限设置
router.put('/:id/limits', auth, requireRole('merchant'), (req, res) => {
  const merchant = db.queryOne('SELECT * FROM merchants WHERE id = ? AND owner_id = ?', [req.params.id, req.user.id]);
  if (!merchant) return res.status(403).json({ code: 403, msg: '无权操作此商家' });

  const { daily_redeem_limit, daily_total_limit } = req.body;
  const updates = [];
  const params = [];

  if (daily_redeem_limit !== undefined) {
    updates.push('daily_redeem_limit = ?');
    params.push(Math.max(0, Number(daily_redeem_limit)));
  }
  if (daily_total_limit !== undefined) {
    updates.push('daily_total_limit = ?');
    params.push(Math.max(0, Number(daily_total_limit)));
  }

  if (updates.length === 0) return res.status(400).json({ code: 400, msg: '没有要更新的内容' });
  params.push(req.params.id);
  db.run(`UPDATE merchants SET ${updates.join(', ')} WHERE id = ?`, params);
  res.json({ code: 0, msg: '更新成功' });
});

module.exports = router;
