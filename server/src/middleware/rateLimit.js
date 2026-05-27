/**
 * 口碑竞猜游戏 - 请求频率限制中间件
 * 基于内存的滑动窗口计数器，无需额外依赖
 */
const rateLimitStore = new Map();

/**
 * @param {Object} opts
 * @param {number} opts.windowMs - 时间窗口（毫秒）
 * @param {number} opts.maxRequests - 窗口内最大请求数
 * @param {string} opts.keyPrefix - 限流键前缀
 */
function rateLimit({ windowMs = 60000, maxRequests = 30, keyPrefix = 'rl' } = {}) {
  return (req, res, next) => {
    // 用用户ID或IP作为限流键
    const key = req.user?.id
      ? `${keyPrefix}:user:${req.user.id}`
      : `${keyPrefix}:ip:${req.ip || req.connection.remoteAddress}`;

    const now = Date.now();
    let record = rateLimitStore.get(key);

    if (!record || now - record.startTime > windowMs) {
      // 新窗口
      record = { startTime: now, count: 1 };
      rateLimitStore.set(key, record);
      return next();
    }

    record.count++;

    if (record.count > maxRequests) {
      const retryAfter = Math.ceil((windowMs - (now - record.startTime)) / 1000);
      res.setHeader('Retry-After', retryAfter);
      return res.status(429).json({
        code: 429,
        msg: `操作过于频繁，请${retryAfter}秒后再试`,
        retry_after: retryAfter
      });
    }

    next();
  };
}

// 定期清理过期记录（每5分钟）
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of rateLimitStore) {
    if (now - record.startTime > 300000) {
      rateLimitStore.delete(key);
    }
  }
}, 300000);

module.exports = rateLimit;
