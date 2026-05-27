/**
 * 口碑竞猜游戏 - 认证路由
 * 注册 / 登录 / 获取用户信息
 */
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('../models/init');
const config = require('../config/default');
const { auth } = require('../middleware/auth');

const router = express.Router();

// ============ 注册 ============
router.post('/register', (req, res) => {
  const { phone, password, nickname, role = 'player', invite_code } = req.body;

  // 邀请码校验（从数据库查询，一次性使用）
  if (!invite_code) {
    return res.status(403).json({ code: 403, msg: '请输入邀请码' });
  }
  const validCode = db.queryOne(
    "SELECT * FROM invite_codes WHERE code = ? AND status = 'active' AND expires_at > datetime('now')",
    [invite_code.toUpperCase()]
  );
  if (!validCode) {
    return res.status(403).json({ code: 403, msg: '邀请码无效或已过期' });
  }

  if (!phone || !password || !nickname) {
    return res.status(400).json({ code: 400, msg: '手机号、密码、昵称不能为空' });
  }
  if (!/^1\d{10}$/.test(phone)) {
    return res.status(400).json({ code: 400, msg: '手机号格式不正确' });
  }
  if (password.length < 6) {
    return res.status(400).json({ code: 400, msg: '密码至少6位' });
  }
  if (!['player', 'merchant'].includes(role)) {
    return res.status(400).json({ code: 400, msg: '角色只能是player或merchant' });
  }

  const existing = db.queryOne('SELECT id FROM users WHERE phone = ?', [phone]);
  if (existing) {
    return res.status(400).json({ code: 400, msg: '该手机号已注册' });
  }

  const id = uuidv4();
  const hashedPwd = bcrypt.hashSync(password, 8);
  const inviteCode = role.toUpperCase().substring(0, 2) + Math.random().toString(36).substring(2, 6).toUpperCase();

  db.run(`INSERT INTO users (id, phone, password, nickname, role, chips, invite_code, level, xp)
    VALUES (?, ?, ?, ?, ?, 1000, ?, 1, 0)`,
    [id, phone, hashedPwd, nickname, role, inviteCode]);

  // 标记邀请码已使用
  db.run("UPDATE invite_codes SET status = 'used', used_count = used_count + 1, used_by = ? WHERE id = ?",
    [id, validCode.id]);

  const token = jwt.sign(
    { id, role, phone },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  res.json({
    code: 0,
    msg: '注册成功',
    data: { token, user: { id, phone, nickname, role, chips: 1000, level: 1, inviteCode } }
  });
});

// ============ 登录 ============
router.post('/login', (req, res) => {
  const { phone, password } = req.body;

  // 登录不需要邀请码

  if (!phone || !password) {
    return res.status(400).json({ code: 400, msg: '手机号和密码不能为空' });
  }

  const user = db.queryOne('SELECT * FROM users WHERE phone = ?', [phone]);
  if (!user) {
    return res.status(400).json({ code: 400, msg: '手机号未注册' });
  }

  if (!bcrypt.compareSync(password, user.password)) {
    return res.status(400).json({ code: 400, msg: '密码错误' });
  }

  const token = jwt.sign(
    { id: user.id, role: user.role, phone: user.phone },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  res.json({
    code: 0,
    msg: '登录成功',
    data: {
      token,
      user: {
        id: user.id, phone: user.phone, nickname: user.nickname,
        role: user.role, is_verified: user.is_verified, chips: Math.max(Number(user.chips), 0),
        level: user.level, xp: user.xp, streak: user.streak, invite_code: user.invite_code
      }
    }
  });
});

// ============ 获取当前用户信息 ============
router.get('/me', auth, (req, res) => {
  const user = db.queryOne('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!user) {
    return res.status(404).json({ code: 404, msg: '用户不存在' });
  }

  res.json({
    code: 0,
    data: {
      id: user.id, phone: user.phone, nickname: user.nickname,
      avatar: user.avatar, bio: user.bio, role: user.role,
      is_verified: user.is_verified, chips: Math.max(Number(user.chips), 0),
      level: user.level, xp: user.xp, streak: user.streak,
      last_checkin: user.last_checkin, invite_code: user.invite_code
    }
  });
});

module.exports = router;
