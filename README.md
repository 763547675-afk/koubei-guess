# 口碑交易游戏 - A3版本

> 从A1项目迁移的**最新开发版本**，与A1旧代码做好区分

## 创建时间
2026-04-23

## 目录结构

```
A3/
├── server/              # 🔧 后端服务（Express + sql.js/SQLite）
│   ├── src/             # 后端源码
│   │   ├── app.js       # 主入口（3秒价格更新+快照写入+WS推送）
│   │   ├── routes/      # API路由（auth/merchant/trade/kline/reward）
│   │   ├── models/      # 数据库初始化+种子
│   │   ├── middleware/   # 中间件（JWT认证等）
│   │   ├── config/      # 配置
│   │   └── services/     # 业务逻辑
│   ├── public/          # 前端静态文件
│   │   ├── player/      # ✅ 玩家端（API对接版，原型UI重构）
│   │   ├── merchant/    # 商家端
│   │   └── admin/       # 管理后台
│   └── data/            # SQLite数据库
│
├── docs/                # 📄 需求文档
│   └── 需求更新/        # 产品需求文档合集（15份）
│
├── ui-reference/        # 🎨 UI参考
│   └── prototype-full.html  # 完整原型（UI标准参考）
│
├── legacy-frontend/     # 📦 旧版前端（A1原始版本，仅供参考对比）
│   ├── player.html      # 旧版玩家端（localStorage版）
│   ├── player-app.js    # 旧版玩家逻辑
│   ├── shared.js        # 旧版共享数据
│   ├── merchant.html    # 旧版商家端
│   ├── admin.html       # 旧版管理后台
│   └── ...
│
└── README.md            # 本文件
```

## A3 vs A1 区别

| 项目 | A1（旧） | A3（新） |
|------|---------|---------|
| 玩家端 | player.html + localStorage | server/public/player/ + API对接 |
| K线周期 | 实时/1H/1天/7天/更多 | **秒级/1分/1H/1天/7天** |
| 价格同步 | K线与实时价不同步 | ✅ 最后一条K线close=当前价 |
| 快照写入 | 仅WS客户端连接时更新 | ✅ 始终更新（3秒sec+1min） |
| 创建商家 | api.js未暴露方法 | ✅ 已修复 |
| is_verified | 列缺失/列表不返回 | ✅ 已修复 |
| UI参考 | 分散在多个原型文件 | 统一以 prototype-full.html 为标准 |

## 启动方式

```bash
cd A3/server
node src/app.js
```

- 玩家端：http://localhost:8080/player
- 商家端：http://localhost:8080/merchant
- 管理后台：http://localhost:8080/admin

## 测试账号

- 管理员：13800000001 / admin123
- 商家：13800000002 / merchant123
- 玩家：13900000001 / player123

## 已知待完善

- 评价功能：后端暂无独立评价路由
- 任务/成就数据：前端模拟，需后端新增API
- 用户资料编辑：需 PUT /api/auth/profile
- 头像上传：需文件上传接口
- 收藏/分享功能：前端占位

## 开发路线图

P3 玩家端完善 → P2 商家端完善 → P1 后端增强 → 全面对接
