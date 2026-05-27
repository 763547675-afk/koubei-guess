/**
 * 口碑竞猜游戏 - 交易路由
 * 下单 / 平仓 / 持仓查询 / 历史订单
 */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/init');
const config = require('../config/default');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

// 下单（买多/买空）
router.post('/open', auth, requireRole('player'), (req, res) => {
  const { merchant_id, direction, leverage, margin } = req.body;

  if (!merchant_id || !direction || !leverage || !margin) {
    return res.status(400).json({ code: 400, msg: '参数不完整' });
  }
  if (!['long', 'short'].includes(direction)) {
    return res.status(400).json({ code: 400, msg: '方向只能是long或short' });
  }
  if (![1, 5, 10, 20, 50].includes(leverage)) {
    return res.status(400).json({ code: 400, msg: '杠杆只能是1/5/10/20/50' });
  }
  if (margin <= 0) {
    return res.status(400).json({ code: 400, msg: '保证金必须大于0' });
  }

  const merchant = db.queryOne("SELECT * FROM merchants WHERE id = ? AND status = 'approved'", [merchant_id]);
  if (!merchant) return res.status(400).json({ code: 400, msg: '商家不存在或未审核' });

  const user = db.queryOne('SELECT chips, is_verified FROM users WHERE id = ?', [req.user.id]);
  if (user.chips < margin) return res.status(400).json({ code: 400, msg: '金豆不足' });

  const openPrice = merchant.reputation;
  const feeRate = config.game.leverageFeeRate[leverage] || 1.0;
  const fee = margin * leverage * 0.001 * feeRate;

  const result = db.transaction(() => {
    const newChips = user.chips - margin - fee;
    db.run('UPDATE users SET chips = ? WHERE id = ?', [newChips, req.user.id]);

    db.run(`INSERT INTO chip_logs (user_id, amount, type, reference_id, balance_after) VALUES (?, ?, 'trade', ?, ?)`,
      [req.user.id, -(margin + fee), null, newChips]);

    const orderId = uuidv4();
    db.run(`INSERT INTO orders (id, user_id, merchant_id, direction, leverage, margin, open_price, fee) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [orderId, req.user.id, merchant_id, direction, leverage, margin, openPrice, fee]);

    // 交易获得经验值
    db.run('UPDATE users SET xp = xp + 10 WHERE id = ?', [req.user.id]);

    const positionId = uuidv4();
    const quantity = margin * leverage / openPrice;
    db.run(`INSERT INTO positions (id, user_id, merchant_id, order_id, direction, leverage, margin, open_price, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [positionId, req.user.id, merchant_id, orderId, direction, leverage, margin, openPrice, quantity]);

    db.run('UPDATE merchants SET total_volume = total_volume + ? WHERE id = ?', [margin * leverage, merchant_id]);

    return { orderId, positionId, fee, newChips };
  });

  // 开仓不再推方向性压力——防止自循环套利（做空→推跌→做空赚钱）
  // 价格由平仓反向压力 + 评价压力 + 随机分量驱动

  res.json({
    code: 0,
    msg: `${direction === 'long' ? '买多' : '买空'}成功`,
    data: {
      order_id: result.orderId, position_id: result.positionId,
      open_price: openPrice, direction, leverage, margin,
      fee: parseFloat(result.fee.toFixed(2)),
      chips_balance: parseFloat(Math.max(result.newChips, 0).toFixed(2))
    }
  });
});

// 平仓
router.post('/close/:positionId', auth, requireRole('player'), (req, res) => {
  const position = db.queryOne(`
    SELECT p.id, p.order_id, p.direction, p.leverage, p.margin, p.open_price, p.merchant_id,
           m.reputation as current_price
    FROM positions p JOIN merchants m ON p.merchant_id = m.id
    WHERE p.id = ? AND p.user_id = ?
  `, [req.params.positionId, req.user.id]);

  if (!position) return res.status(404).json({ code: 404, msg: '持仓不存在' });

  const closePrice = position.current_price;
  const priceChangePercent = (closePrice - position.open_price) / position.open_price;
  let pnl;
  if (position.direction === 'long') {
    pnl = position.margin * position.leverage * priceChangePercent;
  } else {
    pnl = position.margin * position.leverage * (-priceChangePercent);
  }
  const returnAmount = position.margin + pnl;

  const result = db.transaction(() => {
    const user = db.queryOne('SELECT chips FROM users WHERE id = ?', [req.user.id]);
    const newChips = user.chips + returnAmount;
    db.run('UPDATE users SET chips = ? WHERE id = ?', [newChips, req.user.id]);

    db.run(`UPDATE orders SET close_price = ?, pnl = ?, status = 'closed', closed_at = datetime('now') WHERE id = ?`,
      [closePrice, pnl, position.order_id]);

    db.run('DELETE FROM positions WHERE id = ?', [position.id]);

    db.run(`INSERT INTO chip_logs (user_id, amount, type, reference_id, balance_after) VALUES (?, ?, 'trade', ?, ?)`,
      [req.user.id, returnAmount, position.order_id, newChips]);

    return { pnl, returnAmount, newChips, closePrice };
  });

  // 平仓反向压力：平买多→微跌，平买空→微涨
  const closePressureDir = position.direction === 'long' ? -1 : 1;
  const closePressureMag = position.margin * config.priceEngine.closePressureWeight;
  if (global.pushPricePressure) {
    global.pushPricePressure(position.merchant_id, closePressureDir * closePressureMag);
  }

  res.json({
    code: 0,
    msg: result.pnl >= 0 ? '恭喜盈利！' : '本次亏损',
    data: {
      position_id: position.id, direction: position.direction,
      open_price: position.open_price, close_price: result.closePrice,
      leverage: position.leverage, margin: position.margin,
      pnl: parseFloat(result.pnl.toFixed(2)),
      return_amount: parseFloat(Math.max(result.returnAmount, 0).toFixed(2)),
      chips_balance: parseFloat(Math.max(result.newChips, 0).toFixed(2))
    }
  });
});

// 当前持仓
router.get('/positions', auth, requireRole('player'), (req, res) => {
  const positions = db.queryAll(`
    SELECT p.*, m.name as merchant_name, m.reputation as current_price
    FROM positions p JOIN merchants m ON p.merchant_id = m.id
    WHERE p.user_id = ? ORDER BY p.created_at DESC
  `, [req.user.id]);

  // 计算未实现盈亏 + 自动结算价
  const result = positions.map(p => {
    const priceChangePercent = (p.current_price - p.open_price) / p.open_price;
    const unrealized_pnl = p.direction === 'long'
      ? p.margin * p.leverage * priceChangePercent
      : p.margin * p.leverage * (-priceChangePercent);
    // 自动结算价：做多时往下算，做空时往上算
    const liquidation_price = p.direction === 'long'
      ? parseFloat((p.open_price * (1 - 1 / p.leverage * 0.9)).toFixed(2))
      : parseFloat((p.open_price * (1 + 1 / p.leverage * 0.9)).toFixed(2));
    return { ...p, unrealized_pnl: parseFloat(unrealized_pnl.toFixed(2)), liquidation_price };
  });

  res.json({ code: 0, data: result });
});

// 历史订单
router.get('/history', auth, requireRole('player'), (req, res) => {
  const { page = 1, pageSize = 20 } = req.query;
  const offset = (page - 1) * pageSize;

  const orders = db.queryAll(`
    SELECT o.*, m.name as merchant_name
    FROM orders o JOIN merchants m ON o.merchant_id = m.id
    WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT ? OFFSET ?
  `, [req.user.id, Number(pageSize), Number(offset)]);

  res.json({ code: 0, data: { list: orders, page: Number(page), pageSize: Number(pageSize) } });
});

module.exports = router;
