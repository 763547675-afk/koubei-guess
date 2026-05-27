/**
 * 口碑竞猜游戏 - 配置文件
 */
module.exports = {
  // 服务端口
  port: process.env.PORT || 8080,

  // JWT密钥（必须通过 .env 文件配置，不再硬编码）
  jwtSecret: process.env.JWT_SECRET || '',

  // JWT过期时间
  jwtExpiresIn: '7d',

  // 数据库文件路径
  dbPath: process.env.DB_PATH || './data/koubei.db',

  // ============ 游戏核心参数 ============
  game: {
    // 杠杆费率系数
    leverageFeeRate: {
      1: 1.0,
      5: 1.0,
      10: 1.5,
      20: 2.0,
      50: 3.0
    },

    // 系统总盘上限
    totalPoolLimit: 10000,

    // 涨跌限幅
    priceLimit: {
      verified: 0.10,   // 认证用户 ±10%
      normal: 0.20       // 普通用户 ±20%
    },

    // 人气值下限
    popularityFloor: 0.1,

    // 签到奖励
    dailyCheckin: {
      chips: 100,
      streakBonus: 50
    },

    // 任务奖励
    tasks: {
      trade:   { chips: 200, xp: 10, desc: '完成一笔交易' },
      review:  { chips: 100, xp: 5,  desc: '发表一条评价' },
      checkin: { chips: 50,  xp: 2,  desc: '每日签到' },
      invite:  { chips: 500, xp: 20, desc: '邀请一位好友' },
      create:  { chips: 300, xp: 15, desc: '创建一个商家' }
    }
  },

  // ============ 混合价格引擎参数 ============
  priceEngine: {
    tickInterval: 3000,

    // --- 随机分量（调大刺激度） ---
    randomVolatilityMin: 0.05,
    randomVolatilityMax: 0.20,
    surgeProbability: 0.15,
    surgeVolatilityMin: 0.25,
    surgeVolatilityMax: 0.45,
    megaSurgeProbability: 0.08,
    megaSurgeVolatilityMin: 0.45,
    megaSurgeVolatilityMax: 0.80,

    // 趋势与回归
    trendInertiaThreshold: 3,
    trendInertiaBonus: 0.15,
    meanReversionThreshold: 0.60,
    meanReversionStrength: 0.25,

    // 活跃度评分α
    alphaWindowMinutes: 5,

    // ============ α阈值分阶段预设 ============
    // 冷启动（<50用户）：5
    // 内测期（50~100用户）：10
    // 增长期（100~300用户）：20
    // 成熟期（300~1000用户）：50
    // 爆发期（1000+用户）：100
    alphaTradeThreshold: 5,

    alphaMax: 0.7,

    // 真实分量
    pressureDecayMs: 10000,
    tradePressureWeight: 1.0,
    reviewPressurePerStar: 2.5,
    closePressureWeight: 0.3,
    pressureNormFactor: 10,
    maxPressureEffect: 1,

    minPrice: 10,
    basePriceReference: 100
  }
};
