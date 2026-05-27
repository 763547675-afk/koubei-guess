/**
 * 口碑竞猜游戏 - 数据库初始化
 * 使用 sql.js（SQLite的WASM版本，纯JS无需编译）
 * 
 * 注意：sql.js是异步加载的，API也和better-sqlite3不同
 * 这里封装成兼容层，对外暴露和better-sqlite3类似的同步接口
 */
const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const config = require('../config/default');

let db = null;
const dbPath = path.resolve(config.dbPath);

// ============ 初始化数据库 ============
async function initDatabase() {
  // 确保data目录存在
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const SQL = await initSqlJs();

  // 如果数据库文件已存在，加载它
  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(buffer);
    console.log('📂 已加载现有数据库');
  } else {
    db = new SQL.Database();
    console.log('🆕 创建新数据库');
  }

  // 开启外键约束
  db.run('PRAGMA foreign_keys = ON');

  // 创建表
  createTables();

  // 初始化种子数据
  seedData();

  // 保存到文件
  saveDb();

  return db;
}

// ============ 定期保存数据库到文件 ============
function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

// 每5秒自动保存
setInterval(saveDb, 5000);

// ============ 建表 ============
function createTables() {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT UNIQUE,
      password TEXT,
      nickname TEXT NOT NULL,
      avatar TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'player',
      is_verified INTEGER DEFAULT 0,
      level INTEGER DEFAULT 1,
      xp INTEGER DEFAULT 0,
      chips REAL DEFAULT 1000,
      streak INTEGER DEFAULT 0,
      last_checkin TEXT,
      invite_code TEXT UNIQUE,
      invited_by TEXT,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS merchants (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT DEFAULT '美食',
      description TEXT DEFAULT '',
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      cover_image TEXT DEFAULT '',
      images TEXT DEFAULT '[]',
      reputation REAL DEFAULT 100.0,
      popularity REAL DEFAULT 1.0,
      total_volume REAL DEFAULT 0,
      status TEXT DEFAULT 'pending',
      reject_reason TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reputation_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      merchant_id TEXT NOT NULL,
      open_price REAL NOT NULL,
      close_price REAL NOT NULL,
      high_price REAL NOT NULL,
      low_price REAL NOT NULL,
      volume REAL DEFAULT 0,
      period TEXT NOT NULL DEFAULT '1min',
      timestamp TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      direction TEXT NOT NULL,
      leverage INTEGER NOT NULL DEFAULT 1,
      margin REAL NOT NULL,
      open_price REAL NOT NULL,
      close_price REAL,
      fee REAL DEFAULT 0,
      pnl REAL DEFAULT 0,
      status TEXT DEFAULT 'open',
      closed_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS positions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      order_id TEXT NOT NULL,
      direction TEXT NOT NULL,
      leverage INTEGER NOT NULL,
      margin REAL NOT NULL,
      open_price REAL NOT NULL,
      quantity REAL NOT NULL,
      status TEXT DEFAULT 'open',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chip_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL,
      type TEXT NOT NULL,
      reference_id TEXT,
      balance_after REAL NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prize_pools (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      tier TEXT NOT NULL,
      chip_cost REAL NOT NULL,
      prize_name TEXT NOT NULL,
      prize_desc TEXT DEFAULT '',
      discount_rate REAL,
      probability REAL DEFAULT 0.5,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      prize_pool_id TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      prize_name TEXT NOT NULL,
      discount_rate REAL,
      status TEXT DEFAULT 'unused',
      used_at TEXT,
      expires_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 5,
      content TEXT NOT NULL,
      likes INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      unlocked_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      detail TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
    CREATE INDEX IF NOT EXISTS idx_merchants_status ON merchants(status);
    CREATE INDEX IF NOT EXISTS idx_snapshots_merchant ON reputation_snapshots(merchant_id, timestamp);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_positions_user ON positions(user_id);
    CREATE INDEX IF NOT EXISTS idx_chip_logs_user ON chip_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_coupons_user ON coupons(user_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_merchant ON reviews(merchant_id);

    CREATE TABLE IF NOT EXISTS task_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      task_key TEXT NOT NULL,
      claim_date TEXT NOT NULL,
      claimed_at TEXT DEFAULT (datetime('now')),
      UNIQUE(user_id, task_key, claim_date)
    );
    CREATE INDEX IF NOT EXISTS idx_task_claims_user ON task_claims(user_id);

    CREATE TABLE IF NOT EXISTS invite_codes (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'active',
      max_uses INTEGER DEFAULT 1,
      used_count INTEGER DEFAULT 0,
      used_by TEXT,
      expires_at TEXT NOT NULL,
      created_by TEXT NOT NULL,
      batch_id TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_invite_codes_code ON invite_codes(code);
    CREATE INDEX IF NOT EXISTS idx_invite_codes_status ON invite_codes(status);
    CREATE INDEX IF NOT EXISTS idx_invite_codes_batch ON invite_codes(batch_id);
  `);

  // 兼容性：为已存在的数据库添加可能缺失的列
  try {
    db.run(`ALTER TABLE merchants ADD COLUMN is_verified INTEGER DEFAULT 0`);
    console.log('📦 merchants 表已添加 is_verified 列');
  } catch(e) {
    // 列已存在则忽略
  }
  try {
    db.run(`ALTER TABLE prize_pools ADD COLUMN draw_mode TEXT DEFAULT 'probability'`);
    console.log('📦 prize_pools 表已添加 draw_mode 列');
  } catch(e) {
    // 列已存在则忽略
  }
  try {
    db.run(`ALTER TABLE prize_pools ADD COLUMN sort_order INTEGER DEFAULT 0`);
    console.log('📦 prize_pools 表已添加 sort_order 列');
  } catch(e) {
    // 列已存在则忽略
  }
  try {
    db.run(`ALTER TABLE coupons ADD COLUMN redeem_code TEXT`);
    console.log('📦 coupons 表已添加 redeem_code 列');
  } catch(e) {
    // 列已存在则忽略
  }
  try {
    db.run(`ALTER TABLE coupons ADD COLUMN redeem_code_expires_at TEXT`);
    console.log('📦 coupons 表已添加 redeem_code_expires_at 列');
  } catch(e) {
    // 列已存在则忽略
  }
}

// ============ 种子数据 ============
function seedData() {
  const bcrypt = require('bcryptjs');
  const { v4: uuidv4 } = require('uuid');

  // 检查是否已有数据
  const result = queryOne('SELECT COUNT(*) as count FROM users');
  if (result.count > 0) {
    console.log('📊 数据库已有数据，跳过种子初始化');
    return;
  }

  console.log('🌱 初始化种子数据...');

  const hashPassword = (pwd) => bcrypt.hashSync(pwd, 8);

  // 管理员
  run(`INSERT INTO users (id, phone, password, nickname, role, is_verified, chips, invite_code, level, xp)
       VALUES ('admin-001', '13800000001', ?, '系统管理员', 'admin', 1, 99999, 'ADMIN01', 99, 99999)`,
    [hashPassword('admin123')]);

  // 商家用户
  run(`INSERT INTO users (id, phone, password, nickname, role, is_verified, chips, invite_code, level, xp)
       VALUES ('merchant-001', '13800000002', ?, '老王烧烤', 'merchant', 1, 5000, 'MCHT01', 15, 2800)`,
    [hashPassword('merchant123')]);
  run(`INSERT INTO users (id, phone, password, nickname, role, is_verified, chips, invite_code, level, xp)
       VALUES ('merchant-002', '13800000003', ?, '小李火锅', 'merchant', 1, 5000, 'MCHT02', 8, 1200)`,
    [hashPassword('merchant123')]);
  run(`INSERT INTO users (id, phone, password, nickname, role, is_verified, chips, invite_code, level, xp)
       VALUES ('merchant-003', '13800000004', ?, '张记面馆', 'merchant', 0, 3000, 'MCHT03', 5, 600)`,
    [hashPassword('merchant123')]);

  // 玩家
  run(`INSERT INTO users (id, phone, password, nickname, role, is_verified, chips, invite_code, level, xp)
       VALUES ('player-001', '13900000001', ?, '口碑玩家007', 'player', 1, 8520, 'PLAY01', 12, 3500)`,
    [hashPassword('player123')]);
  run(`INSERT INTO users (id, phone, password, nickname, role, is_verified, chips, invite_code, level, xp)
       VALUES ('player-002', '13900000002', ?, '吃瓜大户', 'player', 0, 2300, 'PLAY02', 6, 800)`,
    [hashPassword('player123')]);
  run(`INSERT INTO users (id, phone, password, nickname, role, is_verified, chips, invite_code, level, xp)
       VALUES ('player-003', '13900000003', ?, '口碑猎手', 'player', 1, 15000, 'PLAY03', 18, 6200)`,
    [hashPassword('player123')]);

  // 商家
  run(`INSERT INTO merchants (id, owner_id, name, category, description, address, reputation, popularity, status)
       VALUES ('m-001', 'merchant-001', '老王烧烤', '美食', '深耕福田十年的老字号烧烤，主打新疆风味烤串和精酿啤酒。', '广东·深圳·福田区华强北', 108.50, 8.7, 'approved')`);
  run(`INSERT INTO merchants (id, owner_id, name, category, description, address, reputation, popularity, status)
       VALUES ('m-002', 'merchant-002', '小李火锅', '美食', '重庆老火锅，牛油底料现炒，毛肚鸭肠鲜到飞起。', '广东·深圳·南山区科技园', 85.20, 6.3, 'approved')`);
  run(`INSERT INTO merchants (id, owner_id, name, category, description, address, reputation, popularity, status)
       VALUES ('m-003', 'merchant-003', '张记面馆', '美食', '手工拉面30年，一碗牛肉面治愈整条街。', '广东·深圳·罗湖区东门', 62.80, 3.1, 'approved')`);
  run(`INSERT INTO merchants (id, owner_id, name, category, description, address, reputation, popularity, status)
       VALUES ('m-004', 'merchant-001', '夜色酒吧', '娱乐', '鸡尾酒+爵士乐，深圳夜生活地标。', '广东·深圳·福田区COCO Park', 120.30, 9.2, 'approved')`);
  run(`INSERT INTO merchants (id, owner_id, name, category, description, address, reputation, popularity, status)
       VALUES ('m-005', 'merchant-002', '猫咪咖啡馆', '休闲', '20只布偶猫陪你喝咖啡，撸猫解压圣地。', '广东·深圳·宝安区西乡', 95.60, 7.5, 'pending')`);

  // 奖池（老王烧烤的5级奖池）
  const tiers = [
    { tier: 'normal',    cost: 100,  name: '9折优惠券', rate: 0.9, prob: 0.40 },
    { tier: 'rare',      cost: 300,  name: '8折优惠券', rate: 0.8, prob: 0.25 },
    { tier: 'epic',      cost: 800,  name: '7折优惠券', rate: 0.7, prob: 0.15 },
    { tier: 'legend',    cost: 2000, name: '5折优惠券', rate: 0.5, prob: 0.08 },
    { tier: 'supreme',   cost: 5000, name: '霸王餐券',   rate: 0.0, prob: 0.02 }
  ];
  tiers.forEach(t => {
    run(`INSERT INTO prize_pools (id, merchant_id, tier, chip_cost, prize_name, discount_rate, probability)
         VALUES (?, 'm-001', ?, ?, ?, ?, ?)`,
      [uuidv4(), t.tier, t.cost, t.name, t.rate, t.prob]);
  });

  console.log('✅ 种子数据初始化完成！');
  console.log('   管理员: 13800000001 / admin123');
  console.log('   商家:   13800000002 / merchant123');
  console.log('   玩家:   13900000001 / player123');
}

// ============ 数据库操作封装（兼容better-sqlite3的接口风格）============

/**
 * 执行写操作（INSERT/UPDATE/DELETE）
 * @param {string} sql - SQL语句
 * @param {Array} params - 参数
 */
function run(sql, params = []) {
  db.run(sql, params);
  return { changes: db.getRowsModified() };
}

/**
 * 查询单条记录
 */
function queryOne(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    return row;
  }
  stmt.free();
  return null;
}

/**
 * 查询多条记录
 */
function queryAll(sql, params = []) {
  const results = [];
  const stmt = db.prepare(sql);
  stmt.bind(params);
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

/**
 * 事务执行
 */
function transaction(fn) {
  db.run('BEGIN TRANSACTION');
  try {
    const result = fn();
    db.run('COMMIT');
    saveDb();
    return result;
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
}

module.exports = {
  initDatabase,
  run,
  queryOne,
  queryAll,
  transaction,
  saveDb,
  getDb: () => db
};
