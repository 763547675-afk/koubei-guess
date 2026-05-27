/**
 * 口碑竞猜游戏 - JWT认证中间件
 */
const jwt = require('jsonwebtoken');
const config = require('../config/default');

// 验证Token
function auth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) {
    return res.status(401).json({ code: 401, msg: '请先登录' });
  }
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    req.user = decoded; // { id, role, phone }
    next();
  } catch (err) {
    return res.status(401).json({ code: 401, msg: '登录已过期，请重新登录' });
  }
}

// 角色验证
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ code: 401, msg: '请先登录' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ code: 403, msg: '权限不足' });
    }
    next();
  };
}

module.exports = { auth, requireRole };
