/**
 * 口碑竞猜游戏 - K线数据路由
 */
const express = require('express');
const db = require('../models/init');

const router = express.Router();

// 获取K线数据
router.get('/:merchantId', (req, res) => {
  const { period = '1min', limit = 100 } = req.query;
  const { merchantId } = req.params;

  // 把period传给generateMockKline
  const _period = period;

  const snapshots = db.queryAll(`
    SELECT open_price, close_price, high_price, low_price, volume, timestamp
    FROM reputation_snapshots WHERE merchant_id = ? AND period = ?
    ORDER BY timestamp DESC LIMIT ?
  `, [merchantId, period, Number(limit)]);

  const merchant = db.queryOne('SELECT reputation FROM merchants WHERE id = ?', [merchantId]);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  let kline;
  if (snapshots.length === 0) {
    kline = generateMockKline(merchant.reputation, Number(limit), period);
  } else {
    kline = snapshots.reverse().map((s, idx, arr) => {
      // 为真实快照数据生成前端需要的date标签
      let dateLabel = '';
      try {
        const d = new Date(s.timestamp);
        if (period === 'sec') {
          dateLabel = (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
            String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
        } else if (period === '1min' || period === '5min') {
          dateLabel = (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
            String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        } else if (period === '1day' || period === '1week') {
          dateLabel = (d.getMonth() + 1) + '/' + d.getDate();
        } else {
          dateLabel = (d.getMonth() + 1) + '/' + d.getDate();
        }
      } catch (e) { dateLabel = s.timestamp; }

      // 最后一个数据点的close强制同步为商家当前真实价格
      const isLast = idx === arr.length - 1;
      const closePrice = isLast ? merchant.reputation : s.close_price;
      // 如果是最后一个点，high也要包含当前价
      const highPrice = isLast ? Math.max(s.high_price, merchant.reputation) : s.high_price;

      return {
        timestamp: s.timestamp,
        date: dateLabel,
        open: s.open_price, close: closePrice,
        high: highPrice, low: s.low_price, volume: s.volume
      };
    });
  }

  res.json({
    code: 0,
    data: { merchant_id: merchantId, period, current_price: merchant.reputation, kline }
  });
});

// 实时价格
router.get('/:merchantId/price', (req, res) => {
  const merchant = db.queryOne('SELECT id, name, reputation, popularity FROM merchants WHERE id = ?', [req.params.merchantId]);
  if (!merchant) return res.status(404).json({ code: 404, msg: '商家不存在' });

  res.json({
    code: 0,
    data: {
      merchant_id: merchant.id, name: merchant.name,
      price: merchant.reputation, popularity: merchant.popularity,
      change: parseFloat(((merchant.reputation - 100) / 100 * 100).toFixed(2))
    }
  });
});

function generateMockKline(basePrice, count, period) {
  const kline = [];
  let price = basePrice;
  const now = Date.now();
  
  // 根据周期决定时间间隔（毫秒）
  let intervalMs = 60000; // 默认1分钟
  if (period === 'sec') intervalMs = 3000;       // 3秒（秒级）
  else if (period === '5min') intervalMs = 300000;
  else if (period === '1day') intervalMs = 86400000;
  else if (period === '1week') intervalMs = 604800000;
  else if (period === '1mon') intervalMs = 2592000000;

  for (let i = 0; i < count; i++) {
    const volatility = Math.max(0.5, basePrice * 0.002); // 波动幅度与价格挂钩
    const trend = Math.sin(i / count * Math.PI * 2) * basePrice * 0.001; // 自然趋势
    price += (Math.random() - 0.48 + trend * 0.3) * volatility;
    price = Math.max(price, basePrice * 0.5); // 不低于基础价的50%
    const open = parseFloat(price.toFixed(2));
    const close = parseFloat((price + (Math.random() - 0.5) * volatility).toFixed(2));
    const high = parseFloat((Math.max(open, close) + Math.abs(Math.random()) * volatility * 0.5).toFixed(2));
    const low = parseFloat((Math.min(open, close) - Math.abs(Math.random()) * volatility * 0.5).toFixed(2));
    const volume = parseFloat((Math.random() * 500 + 100).toFixed(1));
    
    const ts = new Date(now - (count - i) * intervalMs);
    const dateStr = ts.toISOString().replace('T', ' ').substring(0, 19);
    
    let dateLabel;
    if (period === 'sec') {
      dateLabel = `${ts.getMonth()+1}/${ts.getDate()} ${String(ts.getHours()).padStart(2,'0')}:${String(ts.getMinutes()).padStart(2,'0')}:${String(ts.getSeconds()).padStart(2,'0')}`;
    } else if (period === '1min' || period === '5min') {
      dateLabel = `${ts.getMonth()+1}/${ts.getDate()} ${String(ts.getHours()).padStart(2,'0')}:${String(ts.getMinutes()).padStart(2,'0')}`;
    } else {
      dateLabel = `${ts.getMonth()+1}/${ts.getDate()}`;
    }
    
    kline.push({ 
      timestamp: ts.toISOString(), 
      time: dateStr,
      date: dateLabel,
      open, close, high, low, volume 
    });
    price = close; // 下一条以这条的close为基准
  }
  return kline;
}

module.exports = router;
