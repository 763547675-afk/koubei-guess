/**
 * player-app.js - 玩家端核心逻辑（V5 - 原型UI重构版）
 * 基于 prototype-full.html 4页面架构，对接后端API
 */
(function () {
  'use strict';

  // ===== 状态 =====
  var currentPage = 'home';
  var selectedMerchantId = null;
  var currentLeverage = 10;
  var currentPeriod = '1min';
  var currentDetailTab = 'kline';
  var currentHomeTab = 'verified';
  var chartInstance = null;
  var klineInited = false;
  var currentKlineData = []; // 缓存当前K线数据，供实时更新使用
  var historyExpanded = false;
  var userRating = 0;

  // 盘口
  var orderBook = { asks: [], bids: [] };
  var orderBookTimer = null;

  // 缓存
  var cachedMerchants = [];
  var cachedPositions = [];
  var cachedHistory = [];
  var cachedCoupons = [];
  var cachedUser = null;
  var cachedRanking = [];

  // 游戏配置
  var gameConfig = {
    feeRate: 0.01,
    leverageFeeRate: { 1: 1.0, 5: 1.0, 10: 1.5, 20: 2.0, 50: 3.0 }
  };

  // 等级配置
  var USER_LEVEL_EXP = { 1: 0, 2: 100, 3: 500, 4: 2000, 5: 5000, 6: 10000, 7: 20000, 8: 50000, 9: 100000, 10: 200000, 11: 500000, 12: 1000000 };
  var USER_LEVEL_NAMES = { 1: '新手玩家', 2: '口碑学徒', 3: '竞猜新手', 4: '口碑达人', 5: '竞猜老手', 6: '口碑专家', 7: '竞猜高手', 8: '口碑大师', 9: '竞猜宗师', 10: '口碑传奇', 11: '至尊玩家', 12: '口碑之神' };

  // 成就定义
  var ACHIEVEMENTS = [
    { id: 'streak7', icon: '🔥', name: '连胜7天', color: '#F0B90B' },
    { id: 'trade100', icon: '📊', name: '竞猜百次', color: '#4d8eff' },
    { id: 'profit1k', icon: '💰', name: '盈利过千', color: '#02C076' },
    { id: 'review10', icon: '⭐', name: '评价达人', color: '#a050ff' },
    { id: 'merchant', icon: '🏪', name: '商家创建', color: '#F6465D' },
    { id: 'draw10', icon: '🎰', name: '抽奖十次', color: '#F0B90B' },
    { id: 'coupon5', icon: '🎫', name: '兑换五券', color: '#4d8eff' },
    { id: 'level5', icon: '🏆', name: '五级玩家', color: '#02C076' },
    { id: 'invite3', icon: '👥', name: '邀请三人', color: '#a050ff' },
    { id: 'checkin30', icon: '📅', name: '签到三十', color: '#F6465D' },
    { id: 'winrate70', icon: '🎯', name: '胜率七成', color: '#F0B90B' },
    { id: 'master', icon: '👑', name: '全面大师', color: '#FFD700' }
  ];

  // 任务定义
  var TASKS = [
    { id: 'trade', icon: '📊', name: '完成一次竞猜', reward: 200, color: '#02C076' },
    { id: 'review', icon: '⭐', name: '评价一个商家', reward: 100, color: '#4d8eff' },
    { id: 'checkin', icon: '📅', name: '每日签到', reward: 50, color: '#F0B90B' },
    { id: 'create', icon: '🏪', name: '创建一个商家', reward: 300, color: '#4d8eff' }
  ];

  // ===== 帮助系统 =====
  function showHelp(id) {
    var tips = {
      'featured_change': '热度涨跌 = 商家的人气变化。涨了说明热度上升，跌了说明热度下降。你可以靠判断涨跌赚金豆。',
      'home_tab': '认证商家 = 平台审核过的真实商家，评价和竞猜更靠谱。全部 = 包含玩家自建的商家。',
      'home_search': '输入商家名称，快速找到你想参与的商家。',
      'detail_direction': '我看好 = 你判断这个商家的热度会涨，涨了就赚金豆。不看好 = 你判断它会跌，跌了也赚金豆。判断对方向就赚，错了就亏。',
      'detail_leverage': '倍数 = 放大倍数。比如10x 就是盈亏放大10倍。新手建议先用 1x-10x，倍数越高风险越大，也越容易自动结算。',
      'detail_margin': '参与金豆 = 你愿意用多少金豆做这次竞猜。亏最多亏掉参与金豆。比如放100块，最多亏100。',
      'detail_liq': '自动结算 = 价格跌/涨到你设定倍数撑不住的位置，系统自动结算，亏掉参与金豆。倍数越高，自动结算越容易发生。',
      'detail_kline': '黄色线 = 商家热度指数走势。线上涨→热度上升，下跌→热度下降。下面柱子 = 每段时间的竞猜量。',
      'detail_orderbook': '这是模拟的买卖挂单，可以看到当前市场上的买入和卖出意向价格，帮你判断方向。',
      'detail_review': '你的评价会影响商家热度指数！好评可能让热度涨，差评可能让热度跌，这就是你的判断依据。',
      'reward_checkin': '每天签到领金豆，连续签到天数越多，奖励越多！中断后会从第1天重新算。',
      'reward_tasks': '完成任务可以领取金豆和经验值（XP）。经验值提升等级，等级高了有称号和特权。',
      'reward_coupon': '点击「使用」按钮生成核销码，到商家店里出示给老板核销，就能兑现奖品。',
      'reward_ranking': '按金豆总数排名，赚得越多排名越高。每周前3名有专属称号！',
      'profile_level': '做任务、做竞猜都能获得经验值（XP）。等级越高，解锁更多成就和特权，竞猜平台服务费可能更低。',
      'profile_stats': '你的竞猜统计：总共做了多少笔、胜率多少、最大赚了多少、最大亏了多少。',
      'profile_logout': '不会，数据保存在云端。换手机登录同一个账号，数据都在。',
      'create_merchant': '点击"商家入驻"跳转到商家端，注册商家账号后即可创建自己的店铺。'
    };
    var msg = tips[id] || '暂无帮助信息';
    showHelpModal(msg);
  }

  function showHelpModal(msg) {
    var old = document.getElementById('helpModal');
    if (old) old.remove();
    var overlay = document.createElement('div');
    overlay.id = 'helpModal';
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:10000;display:flex;align-items:center;justify-content:center';
    overlay.onclick = function(e) { if (e.target === overlay) document.body.removeChild(overlay); };
    var box = document.createElement('div');
    box.style.cssText = 'background:#1e2430;border-radius:16px;padding:24px;max-width:300px;text-align:center;color:#dee2f2;font-size:14px;line-height:1.6;box-shadow:0 0 30px rgba(240,185,11,0.2);margin:16px';
    box.innerHTML = '<div style="font-size:24px;margin-bottom:8px">💡</div><div>' + msg + '</div><button style="margin-top:16px;background:rgba(240,185,11,0.15);color:#F0B90B;border:1px solid rgba(240,185,11,0.3);border-radius:20px;padding:6px 24px;font-size:13px;font-weight:700;cursor:pointer">知道了</button>';
    box.querySelector('button').onclick = function(e) { e.stopPropagation(); document.body.removeChild(overlay); };
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  }

  // 创建帮助图标的工具函数
  function createHelpIcon(helpId) {
    var h = document.createElement('span');
    h.style.cssText = 'display:inline-flex;width:16px;height:16px;border-radius:50%;background:rgba(240,185,11,0.15);color:#F0B90B;font-size:10px;font-weight:700;align-items:center;justify-content:center;cursor:pointer;margin-left:4px;vertical-align:middle;flex-shrink:0';
    h.textContent = '?';
    h.onclick = function(e) { e.stopPropagation(); showHelp(helpId); };
    return h;
  }

  // 挂到 window 上，让 HTML 内联 onclick 能调用
  window.showHelp = showHelp;
  window.createHelpIcon = createHelpIcon;

  // ===== 辅助函数 =====
  function fmt(n, d) { return (n || 0).toFixed(d !== undefined ? d : 2); }
  function fmtK(n) { if (n >= 10000) return (n / 10000).toFixed(1) + '万'; if (n >= 1000) return (n / 1000).toFixed(1) + 'K'; return n; }
  function fmtChange(chg) { return (chg >= 0 ? '+' : '') + fmt(chg) + '%'; }
  function changeColor(chg) { return chg > 0 ? 'text-up' : chg < 0 ? 'text-dn' : 'text-txt2'; }
  function changeBg(chg) { return chg > 0 ? 'rgba(2,192,118,.1)' : chg < 0 ? 'rgba(246,70,93,.1)' : 'rgba(140,144,159,.1)'; }

  function toast(msg) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.style.opacity = '1';
    t.style.transform = 'translate(-50%,-50%) scale(1)';
    setTimeout(function () { t.style.opacity = '0'; t.style.transform = 'translate(-50%,-50%) scale(.8)'; }, 2500);
  }

  function showAppToast(title, msg) {
    document.getElementById('toastTitle').textContent = title;
    document.getElementById('toastMsg').textContent = msg || '';
    document.getElementById('toastOverlay').style.display = 'block';
    document.getElementById('toastBox').style.display = 'block';
  }
  function hideAppToast() {
    document.getElementById('toastOverlay').style.display = 'none';
    document.getElementById('toastBox').style.display = 'none';
  }

  function calcUserLevel(exp) {
    var lvl = 1;
    for (var k in USER_LEVEL_EXP) { if (exp >= USER_LEVEL_EXP[k]) lvl = parseInt(k); }
    return lvl;
  }

  function getSelectedMerchant() {
    if (!selectedMerchantId) return null;
    return cachedMerchants.find(function (m) { return m.id == selectedMerchantId; });
  }

  // ===== 页面切换 =====
  window.switchPage = function (page) {
    currentPage = page;
    document.querySelectorAll('.page').forEach(function (p) { p.classList.remove('active'); });
    document.getElementById('page-' + page).classList.add('active');

    // 导航高亮
    document.querySelectorAll('#globalNav .nav-item').forEach(function (n) {
      n.classList.remove('active');
      if (n.getAttribute('data-page') === page) n.classList.add('active');
    });

    // 详情页和商家信息页隐藏全局导航
    var gNav = document.getElementById('globalNav');
    var dBottom = document.getElementById('detailBottom');
    if (page === 'detail') {
      gNav.style.display = 'none';
      dBottom.style.display = 'block';
      if (!klineInited) { initKline(); klineInited = true; }
      startClock();
    } else if (page === 'merchant') {
      gNav.style.display = 'none';
      dBottom.style.display = 'none';
    } else if (page === 'landing') {
      // 钩子页：隐藏底部导航和详情底部
      gNav.style.display = 'none';
      dBottom.style.display = 'none';
    } else {
      gNav.style.display = 'flex';
      dBottom.style.display = 'none';
    }

    // 滚动到顶部
    window.scrollTo(0, 0);

    // 切到奖励页时刷新数据
    if (page === 'reward') refreshRewardPage();
    // 切到个人中心时刷新数据
    if (page === 'profile') refreshProfilePage();
  };

  // ===== 首页Tab切换 =====
  window.switchHomeTab = function (tab) {
    currentHomeTab = tab;
    document.getElementById('tabVerified').classList.toggle('active', tab === 'verified');
    document.getElementById('tabAll').classList.toggle('active', tab === 'all');
    // 添加Tab帮助按钮（只添加一次）
    if (!window._homeTabHelpAdded) {
      var tabContainer = document.getElementById('tabVerified').parentElement;
      if (tabContainer) {
        tabContainer.appendChild(createHelpIcon('home_tab'));
      }
      window._homeTabHelpAdded = true;
    }
    renderMerchantListHome();
  };

  // ===== 详情页Tab切换 =====
  window.switchDetailTab = function (tab) {
    currentDetailTab = tab;
    // 更新tab样式
    var tabs = document.getElementById('detailTabs').querySelectorAll('.tab-btn');
    tabs.forEach(function (t) { t.classList.remove('active'); });
    if (tab === 'kline') tabs[0].classList.add('active');
    else if (tab === 'reviews') tabs[1].classList.add('active');
    else if (tab === 'benefits') tabs[2].classList.add('active');

    document.getElementById('detailTabKline').style.display = tab === 'kline' ? 'block' : 'none';
    document.getElementById('detailTabReviews').style.display = tab === 'reviews' ? 'block' : 'none';
    document.getElementById('detailTabBenefits').style.display = tab === 'benefits' ? 'block' : 'none';

    // 切到权益Tab时动态加载奖池
    if (tab === 'benefits' && selectedMerchantId) {
      loadAndRenderPrizes(selectedMerchantId);
    }

    // 只在热度走势tab显示底部竞猜按钮，评价和权益tab隐藏
    var dBottom = document.getElementById('detailBottom');
    if (dBottom) {
      dBottom.style.display = (tab === 'kline' && currentPage === 'detail') ? 'block' : 'none';
    }
  };

  // ===== K线周期切换 =====
  window.switchPeriod = function (period, btn) {
    currentPeriod = period;
    if (btn) {
      btn.parentElement.querySelectorAll('.period-btn').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
    }
    var m = getSelectedMerchant();
    if (m) renderKlineChart(m);
  };

  // ===== API数据刷新 =====
  function refreshUserFromAPI() {
    if (!API.isLoggedIn()) return Promise.resolve(null);
    return API.getMe().then(function (res) {
      if (res.code === 0) { cachedUser = res.data; API.saveUser(res.data); return res.data; }
      return null;
    }).catch(function () { return null; });
  }

  function refreshMerchantsFromAPI() {
    return API.getMerchantList().then(function (res) {
      if (res.code === 0) {
        cachedMerchants = (res.data.list || []).map(function (m) {
          return {
            _realId: m.id,  // 保留后端真实UUID，防止被其他逻辑覆盖
            id: m.id, name: m.name, category: m.category || '餐饮美食',
            reputation: m.reputation || m.popularity || 0,
            reputation_score: m.reputation_score || (m.reputation || m.popularity || 0),
            change: m.change !== undefined ? m.change : (Math.random() - 0.5) * 10,
            verified: m.verified || m.is_verified || false,
            description: m.description || m.bio || '',
            address: m.address || '',
            phone: m.phone || '',
            images: m.images || [],
            rating: m.rating || (3 + Math.random() * 2),
            review_count: m.review_count || Math.floor(Math.random() * 2000),
            status: m.status || 'approved',
            owner_id: m.owner_id || m.merchant_id || ''
          };
        });
        return cachedMerchants;
      }
      return [];
    }).catch(function () { return []; });
  }

  function refreshPositionsFromAPI() {
    if (!API.isLoggedIn()) return Promise.resolve([]);
    return API.getPositions().then(function (res) {
      cachedPositions = (res.data || []).map(function (p) {
        return {
          id: p.id, merchantId: p.merchant_id || p.merchantId,
          merchantName: p.merchant_name || p.merchantName || '',
          direction: p.direction || 'long', leverage: p.leverage || 1,
          margin: p.margin || 0, openPrice: p.open_price || p.openPrice || 0,
          currentPrice: p.current_price || p.currentPrice || 0,
          unrealizedPnl: p.unrealized_pnl || p.unrealizedPnl || 0,
          nominalValue: p.nominal_value || p.nominalValue || 0,
          liquidationPrice: p.liquidation_price || p.liquidationPrice || 0,
          createdAt: p.created_at || p.createdAt || ''
        };
      });
      return cachedPositions;
    }).catch(function () { return []; });
  }

  function refreshHistoryFromAPI() {
    if (!API.isLoggedIn()) return Promise.resolve([]);
    return API.getHistory ? API.getHistory().then(function (res) {
      // API返回 { data: { list: [...], page, pageSize } }
      var rawData = res.data;
      cachedHistory = (rawData && rawData.list) ? rawData.list : [];
      return cachedHistory;
    }).catch(function () { return []; }) : Promise.resolve([]);
  }

  function refreshCouponsFromAPI() {
    if (!API.isLoggedIn()) return Promise.resolve([]);
    return API.getCoupons().then(function (res) {
      cachedCoupons = res.data || [];
      return cachedCoupons;
    }).catch(function () { return []; });
  }

  function refreshRankingFromAPI() {
    return API.getRanking('chips', 3).then(function (res) {
      cachedRanking = (res.data && res.data.ranking) || [];
      return cachedRanking;
    }).catch(function () { return []; });
  }

  // ===== 焦点商家轮播 =====
  function renderFeatured() {
    var container = document.getElementById('featuredScroll');
    if (!container) return;
    var ms = cachedMerchants.filter(function (m) { return m.status === 'approved'; });
    // 按涨跌幅绝对值排序取TOP3
    ms.sort(function (a, b) { return Math.abs(b.change) - Math.abs(a.change); });
    var top = ms.slice(0, 3);
    if (top.length === 0) {
      container.innerHTML = '<div class="text-txt2 text-sm p-4">暂无商家数据</div>';
      return;
    }
    container.innerHTML = top.map(function (m) {
      var isUp = m.change >= 0;
      var chgClass = isUp ? 'text-up' : 'text-dn';
      var chgBg = isUp ? 'rgba(2,192,118,.08)' : 'rgba(246,70,93,.08)';
      var barColor = isUp ? 'bg-up' : 'bg-dn';
      var glowColor = isUp ? '#02C076' : '#F6465D';
      var initials = m.name.charAt(0);
      var catLabel = m.category || '';
      var verifyHTML = m.verified ? '<div class="verify-badge" style="padding:1px 6px;font-size:9px"><svg width="8" height="8" viewBox="0 0 24 24" fill="#4d8eff"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>认证</div>' : '';
      // 生成迷你柱状图
      var bars = '';
      for (var i = 0; i < 7; i++) {
        var h = 20 + Math.random() * 80;
        var bc = Math.random() > 0.3 ? barColor : (isUp ? 'bg-dn' : 'bg-up');
        bars += '<div class="mini-bar ' + bc + '" style="height:' + h + '%"></div>';
      }
      return '<div class="featured-card" onclick="selectMerchant(\'' + m.id + '\')">' +
        '<div class="glow" style="background:' + glowColor + '"></div>' +
        '<div class="flex justify-between items-start mb-3 relative z-10">' +
          '<div><div class="flex items-center gap-2"><h3 class="font-bold text-base text-txt">' + m.name + '</h3><span style="display:inline-flex;width:16px;height:16px;border-radius:50%;background:rgba(240,185,11,0.15);color:#F0B90B;font-size:10px;font-weight:700;align-items:center;justify-content:center;cursor:pointer;margin-left:2px" onclick="event.stopPropagation();showHelp(\'featured_change\')">?</span>' + verifyHTML + '</div>' +
          '<span class="text-xs text-txt2 mt-1 block">' + catLabel + '</span></div>' +
          '<div style="background:#252a36;padding:4px 10px;border-radius:8px;text-align:right"><div class="' + chgClass + ' font-bold text-sm">' + fmtChange(m.change) + '</div><div class="text-txt2" style="font-size:10px">今日热度</div></div>' +
        '</div>' +
        '<div class="mini-bars mt-2">' + bars + '</div>' +
      '</div>';
    }).join('');
  }

  // ===== 首页商家列表 =====
  function renderMerchantListHome() {
    var container = document.getElementById('merchantListHome');
    if (!container) return;
    var kw = (document.getElementById('homeSearchInput') || {}).value || '';
    var ms = cachedMerchants.filter(function (m) {
      if (m.status !== 'approved' && m.status !== 'pending') return false;
      if (kw && m.name.indexOf(kw) < 0) return false;
      if (currentHomeTab === 'verified' && !m.verified) return false;
      return true;
    });
    if (ms.length === 0) {
      container.innerHTML = '<div class="text-center text-txt2 py-6">暂无商家</div>';
      return;
    }
    container.innerHTML = ms.map(function (m) {
      var isPending = m.status === 'pending';
      var isUp = m.change >= 0;
      var chgClass = isUp ? 'text-up' : 'text-dn';
      var initials = m.name.charAt(0);
      var avatarBg = m.verified ? '#252a36' : '#252a36';
      var avatarColor = m.verified ? '#adc6ff' : '#8c909f';
      var verifyHTML = m.verified ? '<div class="verify-badge" style="padding:1px 5px;font-size:9px"><svg width="8" height="8" viewBox="0 0 24 24" fill="#4d8eff"><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></div>' : '';
      var pendingTag = isPending ? '<span style="background:rgba(240,185,11,.15);color:#F0B90B;font-size:9px;padding:1px 6px;border-radius:4px;margin-left:4px">审核中</span>' : '';
      var barColor = isUp ? 'bg-up' : 'bg-dn';
      var bars = '';
      for (var i = 0; i < 5; i++) {
        var h = 20 + Math.random() * 80;
        var bc = Math.random() > 0.3 ? barColor : (isUp ? 'bg-dn' : 'bg-up');
        bars += '<div class="mini-bar ' + bc + '" style="width:3px;height:' + h + '%"></div>';
      }
      var clickAction = isPending ? 'showAppToast(\'审核中\',\'该商家正在审核中，暂不可参与\')' : 'selectMerchant(\'' + m.id + '\')';
      var rowOpacity = isPending ? 'opacity:.65;' : '';
      return '<div class="merchant-row" onclick="' + clickAction + '" style="' + rowOpacity + '">' +
        '<div class="flex items-center gap-3">' +
          '<div style="width:40px;height:40px;background:' + avatarBg + ';border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;color:' + avatarColor + ';border:1px solid rgba(66,71,84,.2)">' + initials + '</div>' +
          '<div><div class="flex items-center gap-1.5"><span class="font-bold text-sm text-txt">' + m.name + '</span>' + verifyHTML + pendingTag + '</div>' +
          '<span style="font-size:10px;color:#8c909f">评分: ' + fmt(m.rating, 1) + ' | 评价: ' + fmtK(m.review_count) + '</span></div>' +
        '</div>' +
        '<div class="flex items-center gap-4">' +
          '<div class="mini-bars" style="height:20px;gap:2px">' + bars + '</div>' +
          '<div style="width:56px;text-align:right"><span class="' + chgClass + ' font-bold text-sm">' + fmtChange(m.change) + '</span></div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  window.renderFeaturedAndList = function () {
    renderFeatured();
    renderMerchantListHome();
  };

  window.loadMoreMerchants = function () { toast('已显示全部商家'); };

  // ===== 选择商家 =====
  window.selectMerchant = function (id) {
    var m = cachedMerchants.find(function (x) { return x.id == id; });
    if (!m) return;
    // 审核中的商家不可参与竞猜
    if (m.status === 'pending') {
      showAppToast('审核中', '该商家正在审核中，暂不可参与');
      return;
    }
    selectedMerchantId = m.id;

    // 更新详情页数据
    updateDetailPage(m);
    // 更新商家信息页数据
    updateMerchantPage(m);

    switchPage('detail');
    klineInited = false;
    // 强制重置到K线Tab，防止从上一个商家的权益Tab进来时tab状态残留
    switchDetailTab('kline');
    // 先初始化K线图表，再订阅WS——避免WS推送时chartInstance还未创建
    setTimeout(function () {
      if (!klineInited) { initKline(); klineInited = true; }
      // K线初始化完成后才订阅WebSocket，确保回调里chartInstance已就绪
      var wsMid = (m._realId || m.id);
      API.subscribeMerchant(wsMid, function (mid, price) {
        var merchant = cachedMerchants.find(function (x) { return x.id === mid; });
        if (merchant) {
          merchant.reputation_score = price;
          if (selectedMerchantId == mid) {
            updateDetailPrice(merchant);
            updateKlineLastCandle(price);
            // 实时更新参与记录盈亏
            cachedPositions.forEach(function (p) {
              if (p.merchantId == mid) {
                var priceChange = (price - p.openPrice) / p.openPrice;
                if (p.direction === 'long') {
                  p.unrealizedPnl = p.margin * p.leverage * priceChange;
                } else {
                  p.unrealizedPnl = p.margin * p.leverage * (-priceChange);
                }
                p.currentPrice = price;
              }
            });
            renderPositionList();
          }
        }
      });
    }, 100);
  };

  function updateDetailPage(m) {
    var isUp = m.change >= 0;
    document.getElementById('detailName').textContent = m.name;
    document.getElementById('detailLabel').textContent = m.name + ' 热度指数';
    document.getElementById('detailVerify').style.display = m.verified ? 'inline-flex' : 'none';
    updateDetailPrice(m);
    renderOrderBook(m);
    startOrderBookRefresh(m);
    renderPositionList();
    renderHistoryList();
    updateTradePreview();
    // 加载评价列表
    loadAndRenderReviews(m.id);

    // ===== 详情页帮助按钮（每次更新详情页时检查并添加） =====
    // 4. 我看好/不看好按钮旁
    var tradeBtns = document.querySelectorAll('#detailBottom .trade-btn');
    tradeBtns.forEach(function(btn) {
      if (!btn.parentElement.querySelector('.help-icon-dir')) {
        var h = createHelpIcon('detail_direction');
        h.className = 'help-icon-dir';
        btn.parentElement.appendChild(h);
      }
    });

    // 5. 倍数选择器旁
    var levContainer = document.getElementById('leverageBtns');
    if (levContainer && !levContainer.querySelector('.help-icon-lev')) {
      var hLev = createHelpIcon('detail_leverage');
      hLev.className = 'help-icon-lev';
      levContainer.appendChild(hLev);
    }

    // 6. 参与金豆输入框旁
    var marginInput = document.getElementById('tradeMargin');
    if (marginInput && marginInput.parentElement && !marginInput.parentElement.querySelector('.help-icon-margin')) {
      var hMargin = createHelpIcon('detail_margin');
      hMargin.className = 'help-icon-margin';
      marginInput.parentElement.appendChild(hMargin);
    }

    // 7. 自动结算价显示旁
    var liqEl = document.getElementById('tradeLiquidation');
    if (liqEl && liqEl.parentElement && !liqEl.parentElement.querySelector('.help-icon-liq')) {
      var hLiq = createHelpIcon('detail_liq');
      hLiq.className = 'help-icon-liq';
      liqEl.parentElement.appendChild(hLiq);
    }

    // 8. K线图区域旁
    var klineContainer = document.getElementById('klineChart');
    if (klineContainer && !klineContainer.querySelector('.help-icon-kline')) {
      var hKline = document.createElement('span');
      hKline.className = 'help-icon-kline';
      hKline.style.cssText = 'position:absolute;top:8px;right:8px;display:inline-flex;width:16px;height:16px;border-radius:50%;background:rgba(240,185,11,0.15);color:#F0B90B;font-size:10px;font-weight:700;align-items:center;justify-content:center;cursor:pointer;z-index:10';
      hKline.textContent = '?';
      hKline.onclick = function(e) { e.stopPropagation(); showHelp('detail_kline'); };
      klineContainer.style.position = 'relative';
      klineContainer.appendChild(hKline);
    }

    // 9. 盘口区域旁
    var obContainer = document.getElementById('orderBookAsks');
    if (obContainer && obContainer.parentElement && !obContainer.parentElement.querySelector('.help-icon-ob')) {
      var hOb = document.createElement('span');
      hOb.className = 'help-icon-ob';
      hOb.style.cssText = 'position:absolute;top:4px;right:4px;display:inline-flex;width:16px;height:16px;border-radius:50%;background:rgba(240,185,11,0.15);color:#F0B90B;font-size:10px;font-weight:700;align-items:center;justify-content:center;cursor:pointer;z-index:10';
      hOb.textContent = '?';
      hOb.onclick = function(e) { e.stopPropagation(); showHelp('detail_orderbook'); };
      obContainer.parentElement.style.position = 'relative';
      obContainer.parentElement.appendChild(hOb);
    }

    // 10. 提交评价按钮旁
    var reviewBtn = document.querySelector('#detailTabReviews button[onclick="openReviewModal()"]');
    if (reviewBtn && !reviewBtn.parentElement.querySelector('.help-icon-review')) {
      var hR = createHelpIcon('detail_review');
      hR.className = 'help-icon-review';
      reviewBtn.parentElement.appendChild(hR);
    }
  }

  function updateDetailPrice(m) {
    var isUp = m.change >= 0;
    var price = m.reputation_score || m.reputation || 0;
    document.getElementById('detailPrice').textContent = fmt(price).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var changeEl = document.getElementById('detailChange');
    changeEl.className = changeColor(m.change) + ' font-bold text-base flex items-center px-2 py-0.5 rounded-full';
    changeEl.style.background = changeBg(m.change);
    changeEl.innerHTML = (isUp ? '↑' : '↓') + ' ' + fmtChange(m.change);
    document.getElementById('detailHigh').textContent = fmt(price * 1.008).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    document.getElementById('detailLow').textContent = fmt(price * 0.965).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    document.getElementById('detailVolume').textContent = fmtK(Math.floor(Math.random() * 15000 + 5000));
    document.getElementById('obPrice').textContent = fmt(price).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var obChg = document.getElementById('obChange');
    obChg.textContent = fmtChange(m.change);
    obChg.className = changeColor(m.change) + ' text-xs ml-1';
  }

  // ===== 实时时钟 =====
  var clockTimer = null;
  function startClock() {
    function tick() {
      var el = document.getElementById('detailClock');
      if (el) {
        var now = new Date();
        el.textContent = ('0' + now.getHours()).slice(-2) + ':' +
          ('0' + now.getMinutes()).slice(-2) + ':' +
          ('0' + now.getSeconds()).slice(-2);
      }
    }
    tick();
    if (!clockTimer) clockTimer = setInterval(tick, 1000);
  }

  function updateMerchantPage(m) {
    document.getElementById('merchantPageName').textContent = m.name;
    document.getElementById('merchantTitle').textContent = m.name;
    document.getElementById('merchantVerify').style.display = m.verified ? 'inline-flex' : 'none';
    document.getElementById('merchantLocation').textContent = (m.address || '深圳') + ' · ' + (m.category || '');
    document.getElementById('merchantBio').textContent = m.description || '暂无简介';
    document.getElementById('merchantAddr').textContent = m.address || '广东·深圳';
    document.getElementById('merchantPhone').textContent = m.phone || '--';
    document.getElementById('merchantAvatar').textContent = m.name.charAt(0);
    // 图片
    var imgContainer = document.getElementById('merchantImages');
    var emojis = ['🍖', '🍻', '🎸', '🏮', '🍢', '🎵'];
    imgContainer.innerHTML = emojis.slice(0, 5).map(function (e) {
      return '<div style="aspect-ratio:1;background:linear-gradient(135deg,#252a36,#1b202b);border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:28px;border:1px solid rgba(66,71,84,.1)">' + e + '</div>';
    }).join('') + '<div style="aspect-ratio:1;background:#171b27;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:12px;color:#8c909f;cursor:pointer;border:1px dashed rgba(66,71,84,.3)">+更多</div>';
  }

  // ===== 盘口 =====
  function generateOrderBook(m) {
    var price = m.reputation_score || m.reputation || 5000;
    var asks = [], bids = [];
    for (var i = 0; i < 5; i++) {
      var askP = price + (i + 1) * (1 + Math.random() * 3);
      var bidP = price - (i + 1) * (1 + Math.random() * 3);
      asks.push({ price: askP.toFixed(2), qty: (Math.random() * 50 + 5).toFixed(1) });
      bids.push({ price: bidP.toFixed(2), qty: (Math.random() * 50 + 5).toFixed(1) });
    }
    asks.reverse();
    orderBook = { asks: asks, bids: bids };
  }

  function renderOrderBook(m) {
    generateOrderBook(m);
    var maxQty = 0;
    orderBook.asks.forEach(function (a) { if (parseFloat(a.qty) > maxQty) maxQty = parseFloat(a.qty); });
    orderBook.bids.forEach(function (b) { if (parseFloat(b.qty) > maxQty) maxQty = parseFloat(b.qty); });

    document.getElementById('orderBookAsks').innerHTML = orderBook.asks.map(function (ask) {
      var w = (parseFloat(ask.qty) / maxQty * 100).toFixed(0);
      return '<div class="ob-row"><span class="ob-price text-dn">' + ask.price + '</span><span class="ob-qty">' + ask.qty + '</span><div class="ob-bar-wrap"><div class="ob-bar ask" style="width:' + w + '%"></div></div></div>';
    }).join('');

    document.getElementById('orderBookBids').innerHTML = orderBook.bids.map(function (bid) {
      var w = (parseFloat(bid.qty) / maxQty * 100).toFixed(0);
      return '<div class="ob-row"><span class="ob-price text-up">' + bid.price + '</span><span class="ob-qty">' + bid.qty + '</span><div class="ob-bar-wrap"><div class="ob-bar bid" style="width:' + w + '%"></div></div></div>';
    }).join('');
  }

  function startOrderBookRefresh(m) {
    stopOrderBookRefresh();
    orderBookTimer = setInterval(function () {
      var latestM = cachedMerchants.find(function (x) { return x.id == m.id; });
      if (latestM) renderOrderBook(latestM);
    }, 5000);
  }

  function stopOrderBookRefresh() {
    if (orderBookTimer) { clearInterval(orderBookTimer); orderBookTimer = null; }
  }

  // ===== K线 =====
  function fetchKlineFromAPI(merchantId, period, limit) {
    var apiPeriod = period;
    if (period === 'sec') apiPeriod = 'sec';
    else if (period === '1min') apiPeriod = '1min';
    else if (period === '1h') apiPeriod = '5min';
    else if (period === 'daily') apiPeriod = '1day';
    else if (period === 'weekly') apiPeriod = '1week';

    return API.getKline(merchantId, apiPeriod, limit || 100).then(function (res) {
      if (res.code === 0 && res.data && res.data.kline && res.data.kline.length > 0) {
        return res.data.kline.map(function (k) {
          // 优先使用后端返回的时间字段
          var dateLabel = k.date || k.time || k.timestamp || '';
          // 如果后端返回的是ISO格式，截取为更友好的格式
          if (dateLabel && dateLabel.indexOf('T') >= 0) {
            var d = new Date(dateLabel);
            if (apiPeriod === 'sec') {
              dateLabel = (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
                ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
            } else if (apiPeriod === '1min' || apiPeriod === '5min') {
              dateLabel = (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
                ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
            } else if (apiPeriod === '1day' || apiPeriod === '1week') {
              dateLabel = (d.getMonth() + 1) + '/' + d.getDate();
            } else {
              dateLabel = (d.getMonth() + 1) + '/' + d.getDate();
            }
          }
          return { 
            date: dateLabel, 
            open: parseFloat(k.open), close: parseFloat(k.close), 
            high: parseFloat(k.high), low: parseFloat(k.low), 
            value: parseFloat(k.close), volume: parseInt(k.volume) || 0 
          };
        });
      }
      return null;
    }).catch(function () { return null; });
  }

  function generateMockKline(basePrice, count) {
    var data = [];
    var base = basePrice || 5000;
    var now = Date.now();
    var intervalMs;
    
    // 根据周期决定时间间隔
    if (currentPeriod === 'sec') intervalMs = 3000; // 3秒
    else if (currentPeriod === '1min') intervalMs = 60000; // 1分钟
    else if (currentPeriod === '1h') intervalMs = 300000; // 5分钟
    else if (currentPeriod === 'daily') intervalMs = 86400000; // 1天
    else if (currentPeriod === 'weekly') intervalMs = 604800000; // 7天
    else intervalMs = 60000;

    for (var i = 0; i < (count || 30); i++) {
      var open = base + (Math.random() - 0.45) * (base * 0.002);
      var close = open + (Math.random() - 0.4) * (base * 0.0015);
      var high = Math.max(open, close) + Math.random() * (base * 0.001);
      var low = Math.min(open, close) - Math.random() * (base * 0.001);
      var vol = Math.floor(Math.random() * 500 + 100);

      // 根据周期生成不同格式的标签
      var labelDate = new Date(now - (count - i) * intervalMs);
      var dateStr;
      if (currentPeriod === 'sec') {
        dateStr = (labelDate.getMonth() + 1) + '/' + labelDate.getDate() + ' ' +
          ('0' + labelDate.getHours()).slice(-2) + ':' + ('0' + labelDate.getMinutes()).slice(-2) + ':' + ('0' + labelDate.getSeconds()).slice(-2);
      } else if (currentPeriod === '1min' || currentPeriod === '1h') {
        dateStr = (labelDate.getMonth() + 1) + '/' + labelDate.getDate() + ' ' +
          ('0' + labelDate.getHours()).slice(-2) + ':' + ('0' + labelDate.getMinutes()).slice(-2);
      } else if (currentPeriod === 'daily') {
        dateStr = (labelDate.getMonth() + 1) + '/' + labelDate.getDate();
      } else if (currentPeriod === 'weekly') {
        dateStr = 'W' + Math.ceil((labelDate.getDate() + 6) / 7);
      } else {
        dateStr = (labelDate.getMonth() + 1) + '/' + labelDate.getDate();
      }

      data.push({
        date: dateStr,
        open: open, close: close, high: high, low: low,
        value: close, volume: vol
      });
      base = close;
    }
    return data;
  }

  function initKline() {
    var m = getSelectedMerchant();
    if (m) renderKlineChart(m);
  }

  function renderKlineChart(m) {
    var chartDom = document.getElementById('klineChart');
    if (!chartDom) return;

    // 首次初始化或已销毁时创建实例（避免每次都dispose重建）
    if (!chartInstance || chartInstance.isDisposed()) {
      chartInstance = echarts.init(chartDom, 'dark', { renderer: 'canvas' });
      // 绑定resize事件（只绑定一次）
      window.addEventListener('resize', function () {
        if (chartInstance && !chartInstance.isDisposed()) chartInstance.resize();
        if (landingChartInstance && !landingChartInstance.isDisposed()) landingChartInstance.resize();
      });
    }

    var basePrice = m.reputation_score || m.reputation || 5000;

    // 先用模拟数据快速渲染
    var mockData = generateMockKline(basePrice, 30);
    // 让模拟数据最后一根对齐实时价格
    if (mockData.length > 0) {
      var last = mockData[mockData.length - 1];
      last.close = basePrice;
      last.high = Math.max(last.high, basePrice);
      last.low = Math.min(last.low, basePrice);
      last.value = basePrice;
    }
    currentKlineData = mockData;
    setKlineOption(mockData, basePrice);

    // 再从API获取真实数据，获取后平滑更新
    fetchKlineFromAPI(m.id, currentPeriod, 100).then(function (apiData) {
      if (apiData && apiData.length > 0) {
        // 确保API数据最后一根也同步实时价格
        if (apiData.length > 0) {
          var lastApi = apiData[apiData.length - 1];
          lastApi.close = basePrice;
          lastApi.high = Math.max(lastApi.high, basePrice);
          lastApi.low = Math.min(lastApi.low, basePrice);
          lastApi.value = basePrice;
        }
        currentKlineData = apiData;
        setKlineOption(apiData, basePrice);
      }
    });
  }

  // WS推送价格时，实时更新K线最后一根蜡烛
  function updateKlineLastCandle(price) {
    if (!chartInstance || chartInstance.isDisposed()) return;
    if (!currentKlineData || currentKlineData.length === 0) return;

    var last = currentKlineData[currentKlineData.length - 1];
    last.close = price;
    last.high = Math.max(last.high, price);
    last.low = Math.min(last.low, price);
    last.value = price;

    // 实时价格标记线配置（与setKlineOption中的markLine保持一致）
    var markLineUpdate = {
      silent: true, symbol: 'none',
      lineStyle: { color: '#F0B90B', type: 'dashed', width: 1 },
      label: {
        show: true, position: 'insideEndTop', formatter: fmt(price),
        color: '#F0B90B', fontSize: 10, fontWeight: 'bold',
        backgroundColor: 'rgba(14,19,30,0.8)', padding: [2, 4], borderRadius: 2
      },
      data: [{ yAxis: price }]
    };

    var isCandle = currentPeriod !== 'sec';
    if (isCandle) {
      chartInstance.setOption({
        series: [
          { data: currentKlineData.map(function (x) { return [x.open, x.close, x.low, x.high]; }), markLine: markLineUpdate },
          { data: currentKlineData.map(function (x) { return x.volume || 0; }) }
        ]
      });
    } else {
      chartInstance.setOption({
        series: [
          { data: currentKlineData.map(function (x) { return x.value; }), markLine: markLineUpdate },
          { data: currentKlineData.map(function (x) { return x.volume || 0; }) }
        ]
      });
    }
  }

  function setKlineOption(data, currentPrice) {
    if (!chartInstance || chartInstance.isDisposed()) return;
    var isCandle = currentPeriod !== 'sec';

    // 确保每条数据都有有效的date标签
    var labels = data.map(function (x, idx) {
      if (x.date && x.date !== 'undefined') return x.date;
      // fallback: 根据索引生成日期
      var d = new Date();
      d.setDate(d.getDate() - (data.length - 1 - idx));
      return (d.getMonth() + 1) + '/' + d.getDate();
    });

    // 实时价格标记线
    var markLineConfig = {};
    if (currentPrice) {
      markLineConfig = {
        silent: true,
        symbol: 'none',
        lineStyle: { color: '#F0B90B', type: 'dashed', width: 1 },
        label: {
          show: true,
          position: 'insideEndTop',
          formatter: fmt(currentPrice),
          color: '#F0B90B',
          fontSize: 10,
          fontWeight: 'bold',
          backgroundColor: 'rgba(14,19,30,0.8)',
          padding: [2, 4],
          borderRadius: 2
        },
        data: [{ yAxis: currentPrice }]
      };
    }

    var series = [];
    if (isCandle) {
      series.push({
        name: 'K线', type: 'candlestick',
        data: data.map(function (x) { return [x.open, x.close, x.low, x.high]; }),
        itemStyle: { color: '#02C076', color0: '#F6465D', borderColor: '#02C076', borderColor0: '#F6465D' },
        markLine: markLineConfig
      });
    } else {
      series.push({
        name: '人气', type: 'line', data: data.map(function (x) { return x.value; }),
        smooth: true, lineStyle: { color: '#F59E0B', width: 2 },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(245,158,11,0.5)' }, { offset: 1, color: 'rgba(245,158,11,0.1)' }]) },
        itemStyle: { color: '#F59E0B' }, symbol: 'none',
        markLine: markLineConfig
      });
    }
    series.push({
      name: '成交量', type: 'bar', data: data.map(function (x) { return x.volume || 0; }),
      xAxisIndex: 1, yAxisIndex: 1, barWidth: 6,
      itemStyle: {
        color: function (p) {
          return data[p.dataIndex].close >= data[p.dataIndex].open ? 'rgba(2,192,118,0.5)' : 'rgba(246,70,93,0.5)';
        }
      }
    });

    chartInstance.setOption({
      animation: false,
      backgroundColor: 'transparent',
      grid: [{ left: 50, right: 16, top: 16, height: '55%' }, { left: 50, right: 16, top: '75%', height: '18%' }],
      xAxis: [
        { type: 'category', data: labels, axisLine: { lineStyle: { color: '#424754' } }, axisLabel: { color: '#8c909f', fontSize: 10 }, splitLine: { show: false }, gridIndex: 0 },
        { type: 'category', data: labels, axisLine: { lineStyle: { color: '#424754' } }, axisLabel: { show: false }, splitLine: { show: false }, gridIndex: 1 }
      ],
      yAxis: [
        { scale: true, axisLine: { show: false }, axisLabel: { color: '#8c909f', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(66,71,84,0.3)' } }, gridIndex: 0 },
        { scale: true, axisLine: { show: false }, axisLabel: { show: false }, splitLine: { lineStyle: { color: 'rgba(66,71,84,0.2)' } }, gridIndex: 1 }
      ],
      dataZoom: [{ type: 'inside', xAxisIndex: [0, 1], start: 50, end: 100 }],
      tooltip: { trigger: 'axis', backgroundColor: '#1b202b', borderColor: '#424754', textStyle: { color: '#dee2f2', fontSize: 12 } },
      series: series
    });
  }

  // ===== 竞猜 =====
  window.setLeverage = function (lev, btn) {
    currentLeverage = lev;
    var btns = document.getElementById('leverageBtns');
    if (btns) btns.querySelectorAll('.lev-btn').forEach(function (b) { b.classList.remove('active'); });
    if (btn) btn.classList.add('active');
    updateTradePreview();
  };

  window.setMarginPct = function (pct) {
    var user = cachedUser || API.getLocalUser();
    var chips = (user && user.chips) || 1000;
    var margin = Math.floor(chips * pct / 100);
    var el = document.getElementById('tradeMargin');
    if (el) el.value = margin;
    updateTradePreview();
  };

  function updateTradePreview() {
    var m = getSelectedMerchant();
    var margin = parseFloat((document.getElementById('tradeMargin') || {}).value) || 0;
    var price = m ? (m.reputation_score || m.reputation || 0) : 0;
    var nominal = margin * currentLeverage;
    var feeRate = gameConfig.leverageFeeRate[currentLeverage] || 1.0;
    var fee = nominal * gameConfig.feeRate * feeRate;
    var liqPrice = '--';
    if (price > 0 && margin > 0) {
      liqPrice = (price * (1 - 1 / currentLeverage * 0.9)).toFixed(2);
    }

    var nominalEl = document.getElementById('tradeNominal');
    if (nominalEl) nominalEl.textContent = fmt(nominal, 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var liqEl = document.getElementById('tradeLiquidation');
    if (liqEl) liqEl.textContent = liqPrice;
    var feeEl = document.getElementById('tradeFee');
    if (feeEl) feeEl.textContent = fmt(fee) + ' 金豆';
  }

  window.openPosition = function (direction) {
    if (!API.isLoggedIn()) { showLoginModal(); return; }
    if (!selectedMerchantId) { toast('请先选择商家'); return; }
    var margin = parseFloat((document.getElementById('tradeMargin') || {}).value) || 0;
    if (margin <= 0) { toast('请输入参与金豆'); return; }

    var m = getSelectedMerchant();
    var realMerchantId = (m && m._realId) || selectedMerchantId;
    API.openPosition(realMerchantId, direction, currentLeverage, margin).then(function (res) {
      if (res.code === 0) {
        toast(direction === 'long' ? '我看好成功！🚀' : '不看好成功！📉');
        refreshPositionsFromAPI().then(function () { renderPositionList(); });
        refreshHistoryFromAPI().then(function () { renderHistoryList(); updateTradeStats(); });
        refreshUserFromAPI().then(function () { updateHomeChips(); updateXPDisplay(); });
      } else {
        toast(res.msg || '参与失败');
      }
    }).catch(function (e) { toast('参与异常：' + (e.message || '')); });
  };

  window.closePosition = function (posId) {
    API.closePosition(posId).then(function (res) {
      if (res.code === 0) {
        toast('结算成功！');

        // 1. 立即从本地缓存中移除该参与记录（界面瞬间更新）
        cachedPositions = cachedPositions.filter(function(p) {
          return p.id !== posId;
        });
        renderPositionList();

        // 2. 异步刷新参与记录（校验后端数据）
        refreshPositionsFromAPI().then(function () {
          // 若后端仍返回该竞猜单（极低概率），延迟重试一次
          var stillExists = cachedPositions.some(function(p) { return p.id === posId; });
          if (stillExists) {
            console.warn('[P0-2] 后端参与记录仍存在 ' + posId + '，200ms后重试刷新');
            setTimeout(function() {
              refreshPositionsFromAPI().then(function () { renderPositionList(); });
            }, 200);
          } else {
            renderPositionList();
          }
        });

        // 3. 刷新历史记录和用户余额
        refreshHistoryFromAPI().then(function () {
          renderHistoryList();
          updateTradeStats();
        });
        refreshUserFromAPI().then(function () {
          updateHomeChips();
          updateXPDisplay();
        });
      } else {
        toast(res.msg || '结算失败');
      }
    }).catch(function (e) { toast('结算异常'); });
  };

  // ===== 参与记录列表 =====
  function renderPositionList() {
    var container = document.getElementById('positionList');
    var countEl = document.getElementById('posCount');
    if (!container) return;
    var positions = cachedPositions;
    if (countEl) countEl.textContent = positions.length + ' 笔';
    if (positions.length === 0) {
      container.innerHTML = '<div class="text-center text-txt2 py-4">暂无参与记录</div>';
      return;
    }
    container.innerHTML = positions.map(function (p) {
      var isLong = p.direction === 'long';
      var dirLabel = isLong ? '我看好' : '不看好';
      var dirBg = isLong ? 'rgba(2,192,118,.15)' : 'rgba(246,70,93,.15)';
      var dirColor = isLong ? '#02C076' : '#F6465D';
      var pnlClass = p.unrealizedPnl >= 0 ? 'text-up' : 'text-dn';
      var pnlPct = p.margin > 0 ? (p.unrealizedPnl / p.margin * 100).toFixed(2) : '0';
      return '<div style="padding:10px 0;border-bottom:1px solid rgba(66,71,84,.15)">' +
        '<div class="flex justify-between items-center mb-1">' +
          '<div class="flex items-center gap-2"><span style="background:' + dirBg + ';color:' + dirColor + ';font-size:11px;font-weight:700;padding:2px 8px;border-radius:4px">' + dirLabel + ' ' + p.leverage + 'x</span><span class="text-txt text-sm font-bold">参与金豆 ' + p.margin + '</span></div>' +
          '<span class="' + pnlClass + ' font-bold">' + (p.unrealizedPnl >= 0 ? '+' : '') + fmt(p.unrealizedPnl) + ' (' + (p.unrealizedPnl >= 0 ? '+' : '') + pnlPct + '%)</span>' +
        '</div>' +
        '<div class="flex justify-between items-center text-txt2" style="font-size:11px">' +
          '<div class="flex gap-4"><span>参与: ' + fmt(p.openPrice) + '</span><span>自动结算: ' + fmt(p.liquidationPrice) + '</span></div>' +
          '<button style="background:rgba(246,70,93,.1);color:#F6465D;border:1px solid rgba(246,70,93,.25);border-radius:6px;padding:3px 12px;font-size:11px;font-weight:700;cursor:pointer" onclick="closePosition(\'' + p.id + '\')">结算</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // ===== 历史记录 =====
  function renderHistoryList() {
    var container = document.getElementById('historyList');
    if (!container) return;
    if (cachedHistory.length === 0) {
      container.innerHTML = '<div class="text-center text-txt2 py-4">暂无历史竞猜</div>';
      return;
    }
    var list = historyExpanded ? cachedHistory : cachedHistory.slice(0, 3);
    container.innerHTML = list.map(function (h) {
      var isLong = (h.direction || 'long') === 'long';
      var dirLabel = isLong ? '我看好' : '不看好';
      var dirBg = isLong ? 'rgba(2,192,118,.15)' : 'rgba(246,70,93,.15)';
      var dirColor = isLong ? '#02C076' : '#F6465D';
      var pnlClass = (h.pnl || h.profit || 0) >= 0 ? 'text-up' : 'text-dn';
      var pnl = h.pnl || h.profit || 0;
      var lev = h.leverage || 1;
      return '<div style="padding:10px 0;border-bottom:1px solid rgba(66,71,84,.1)">' +
        '<div class="flex justify-between items-center mb-1">' +
          '<div class="flex items-center gap-2"><span style="background:' + dirBg + ';color:' + dirColor + ';font-size:10px;font-weight:700;padding:2px 6px;border-radius:3px">' + dirLabel + ' ' + lev + 'x</span><span class="text-txt2" style="font-size:11px">' + (h.merchant_name || '') + '</span></div>' +
          '<span class="' + pnlClass + ' font-bold text-sm">' + (pnl >= 0 ? '+' : '') + fmt(pnl) + '</span>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  window.toggleHistoryExpand = function () {
    historyExpanded = !historyExpanded;
    var btn = document.getElementById('toggleHistory');
    if (btn) btn.textContent = historyExpanded ? '收起 ▲' : '展开全部 ▼';
    renderHistoryList();
  };

  // ===== 奖励中心 =====
  function refreshRewardPage() {
    refreshUserFromAPI().then(function (u) {
      if (u) {
        document.getElementById('rewardChips').textContent = (u.chips || 0).toLocaleString();
        document.getElementById('checkinDays').textContent = u.streak || 0;
        renderCheckinDots(u.streak || 0);
      }
    });
    refreshCouponsFromAPI().then(function () { renderCouponList(); });
    refreshRankingFromAPI().then(function () { renderRankingList(); });
    renderTaskList();
    renderAchieveGrid();

    // ===== 奖励中心帮助按钮（只添加一次） =====
    if (!window._rewardHelpAdded) {
      // 11. 签到区域
      var checkinBtn = document.getElementById('checkinBtn');
      if (checkinBtn && checkinBtn.parentElement && !checkinBtn.parentElement.querySelector('.help-icon-checkin')) {
        var hCheckin = createHelpIcon('reward_checkin');
        hCheckin.className = 'help-icon-checkin';
        checkinBtn.parentElement.appendChild(hCheckin);
      }

      // 12. 任务列表标题旁
      var taskProgress = document.getElementById('taskProgress');
      if (taskProgress && taskProgress.parentElement && !taskProgress.parentElement.querySelector('.help-icon-task')) {
        var hTask = createHelpIcon('reward_tasks');
        hTask.className = 'help-icon-task';
        taskProgress.parentElement.appendChild(hTask);
      }

      // 13. 兑换券标题旁
      var couponCount = document.getElementById('couponCount');
      if (couponCount && couponCount.parentElement && !couponCount.parentElement.querySelector('.help-icon-coupon')) {
        var hCoupon = createHelpIcon('reward_coupon');
        hCoupon.className = 'help-icon-coupon';
        couponCount.parentElement.appendChild(hCoupon);
      }

      // 14. 排行榜标题旁
      var rankingList = document.getElementById('rankingList');
      if (rankingList && rankingList.parentElement && !rankingList.parentElement.querySelector('.help-icon-ranking')) {
        var hRanking = createHelpIcon('reward_ranking');
        hRanking.className = 'help-icon-ranking';
        rankingList.parentElement.appendChild(hRanking);
      }

      window._rewardHelpAdded = true;
    }
  }

  function renderCheckinDots(streak) {
    var container = document.getElementById('checkinDots');
    if (!container) return;
    var html = '';
    for (var i = 1; i <= 7; i++) {
      var done = i <= (streak % 7 || (streak > 0 ? 7 : 0));
      var isToday = i === ((streak % 7) || 7);
      html += '<div style="text-align:center;flex:1">' +
        '<div style="width:28px;height:28px;border-radius:50%;' +
          (done ? 'background:rgba(240,185,11,.15);color:#F0B90B;' : 'background:#252a36;color:#424754;') +
          'font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;margin:0 auto 4px">' +
          (done ? '✓' : i) +
        '</div>' +
        '<div class="' + (isToday ? '' : 'text-txt3') + '" style="font-size:9px;' + (isToday ? 'color:#F0B90B;font-weight:600' : '') + '">' +
          (isToday ? '今天' : 'Day' + i) +
        '</div>' +
      '</div>';
    }
    container.innerHTML = html;
  }

  window.doCheckin = function () {
    API.checkin().then(function (res) {
      if (res.code === 0) {
        var chipsEarned = res.data.chips_earned || 100;
        var streak = res.data.streak || ((cachedUser && cachedUser.streak || 0) + 1);
        toast('签到成功！+' + chipsEarned + '金豆 🔥');
        var btn = document.getElementById('checkinBtn');
        if (btn) { 
          btn.textContent = '已签到 ✓'; 
          btn.style.opacity = '0.6'; 
          btn.style.backgroundColor = 'rgba(2,192,118,0.15)';
          btn.style.color = '#02C076';
          btn.onclick = null; 
        }
        refreshRewardPage();
      } else {
        toast(res.msg || '今日已签到');
      }
    }).catch(function () { toast('签到异常'); });
  };

  window.doDrawPrize = function (tier) {
    if (!API.isLoggedIn()) { showLoginModal(); return; }
    if (!selectedMerchantId) { toast('请先选择商家'); return; }
    var costs = { normal: 100, rare: 300, epic: 800, legend: 2000, supreme: 5000 };
    var cost = costs[tier] || 100;
    var user = cachedUser || API.getLocalUser();
    if (user && user.chips < cost) {
      showAppToast('金豆不足', '需要 ' + cost + ' 金豆才能抽奖');
      return;
    }
    var m = getSelectedMerchant();
    var realMerchantId = (m && m._realId) || selectedMerchantId;
    API.drawPrize(realMerchantId, tier).then(function (res) {
      if (res.code === 0) {
        var data = res.data || {};
        if (data.is_win) {
          showAppToast('🎉 恭喜中奖！', data.coupon ? '获得「' + data.coupon.prize_name + '」兑换券，已存入我的兑换券！' : '恭喜！');
          // 撒花效果
          for (var i = 0; i < 20; i++) {
            var dot = document.createElement('div');
            dot.className = 'confetti-dot';
            dot.style.left = Math.random() * 100 + 'vw';
            dot.style.background = ['#F0B90B', '#4d8eff', '#02C076', '#F6465D', '#a050ff'][Math.floor(Math.random() * 5)];
            dot.style.animationDelay = Math.random() * 1 + 's';
            document.body.appendChild(dot);
            setTimeout(function (el) { el.remove(); }, 4000, dot);
          }
        } else {
          showAppToast('抽奖结果', '很遗憾，未中奖。再试试手气吧！');
        }
        refreshUserFromAPI().then(function () { updateHomeChips(); });
        refreshCouponsFromAPI().then(function () { renderCouponList(); });
      } else {
        toast(res.msg || '抽奖失败');
      }
    }).catch(function () { toast('抽奖异常'); });
  };

  // 使用兑换券（玩家端核销）
  window.useCoupon = function(couponId, prizeName, merchantId) {
    if (!couponId) { toast('兑换券信息错误'); return; }
    if (!confirm('确认使用此兑换券？将生成核销码供商家验证。')) return;

    // 调用后端生成核销码
    API.redeemCoupon(couponId).then(function(res) {
      if (res.code === 0) {
        showRedeemCodeModal(res.data);
        refreshCouponsFromAPI().then(function() { renderCouponList(); });
      } else {
        toast(res.msg || '核销码生成失败，请稍后再试');
      }
    }).catch(function() { toast('网络异常'); });
  };

  // 核销码展示弹窗
  function showRedeemCodeModal(data) {
    var redeemCode = data.redeem_code;
    var expiresAt = new Date(data.expires_at).getTime();
    var prizeName = data.prize_name;

    var overlay = document.createElement('div');
    overlay.id = 'redeemCodeOverlay';
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.85);z-index:9999;display:flex;align-items:center;justify-content:center';

    var card = document.createElement('div');
    card.style.cssText = 'background:linear-gradient(135deg,#1a1f2e,#0e131e);border:2px solid #F0B90B;border-radius:16px;padding:28px 24px;text-align:center;max-width:300px;width:85%';

    var closeBtn = document.createElement('div');
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'position:absolute;top:12px;right:16px;color:#8c909f;font-size:18px;cursor:pointer';
    closeBtn.onclick = function() { document.body.removeChild(overlay); clearInterval(countdownTimer); };

    var title = document.createElement('div');
    title.textContent = '🎫 核销码';
    title.style.cssText = 'font-size:16px;font-weight:700;color:#F0B90B;margin-bottom:12px';

    var nameEl = document.createElement('div');
    nameEl.textContent = prizeName;
    nameEl.style.cssText = 'font-size:14px;color:#dee2f2;margin-bottom:16px';

    var codeEl = document.createElement('div');
    codeEl.style.cssText = 'font-size:40px;font-weight:900;color:#F0B90B;letter-spacing:8px;font-family:monospace;margin:16px 0';

    // 逐字显示核销码动画
    var codeChars = redeemCode.split('');
    var shownCode = '';
    codeChars.forEach(function(ch, i) {
      setTimeout(function() {
        shownCode += ch;
        codeEl.textContent = shownCode;
      }, i * 80);
    });

    var countdownEl = document.createElement('div');
    countdownEl.style.cssText = 'font-size:13px;color:#8c909f;margin-top:12px';

    var tip = document.createElement('div');
    tip.textContent = '请出示给商家核销';
    tip.style.cssText = 'font-size:12px;color:#8c909f;margin-top:16px;padding-top:12px;border-top:1px solid rgba(66,71,84,.3)';

    var statusBadge = document.createElement('div');
    statusBadge.textContent = '待核销';
    statusBadge.style.cssText = 'display:inline-block;background:rgba(240,185,11,.15);color:#F0B90B;font-size:11px;font-weight:700;padding:3px 10px;border-radius:4px;margin-top:8px';

    card.appendChild(closeBtn);
    card.appendChild(title);
    card.appendChild(nameEl);
    card.appendChild(codeEl);
    card.appendChild(countdownEl);
    card.appendChild(tip);
    card.appendChild(statusBadge);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    // 倒计时
    var countdownTimer = setInterval(function() {
      var remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      var min = Math.floor(remaining / 60);
      var sec = remaining % 60;
      countdownEl.textContent = '有效期剩余 ' + min + ':' + (sec < 10 ? '0' : '') + sec;

      if (remaining <= 0) {
        clearInterval(countdownTimer);
        countdownEl.textContent = '核销码已过期';
        countdownEl.style.color = '#F6465D';
        statusBadge.textContent = '已过期';
        statusBadge.style.background = 'rgba(246,70,93,.15)';
        statusBadge.style.color = '#F6465D';
        // 刷新兑换券列表（过期后恢复可用）
        refreshCouponsFromAPI().then(function() { renderCouponList(); });
        // 3秒后自动关闭弹窗
        setTimeout(function() { if (overlay.parentNode) overlay.style.display = 'none'; }, 3000);
      }
    }, 1000);
  }

  // 动态加载并渲染奖池内容（按等级分组展示）
  function loadAndRenderPrizes(merchantId) {
    var container = document.getElementById('prizeTierContainer');
    var countEl = document.getElementById('prizeTierCount');
    if (!container) return;

    // 用后端真实UUID调接口，防止前端id被覆盖导致404
    var m = getSelectedMerchant();
    var realId = (m && m._realId) || merchantId;

    API.getMerchantPrizes(realId).then(function(res) {
      // 同时获取兑换剩余次数
      var remainPromise = fetch('/api/merchant/' + realId + '/redeem-remaining', {
        headers: { 'Authorization': 'Bearer ' + (API.getToken() || '') }
      }).then(function(r) { return r.json(); }).catch(function() { return { code: -1 }; });

      remainPromise.then(function(remainRes) {
        var remaining = (remainRes.code === 0 && remainRes.data) ? remainRes.data : null;
        _renderPrizesInner(res, remaining, container, countEl);
      });
    }).catch(function() {
      container.innerHTML = '<div class="text-center text-txt2 py-4">加载奖池失败</div>';
    });
  }

  // 奖品渲染内部函数
  function _renderPrizesInner(res, remaining, container, countEl) {
    var prizes = (res.data && res.data.prizes) || [];

    // 按等级分组
    var grouped = {};
    prizes.forEach(function(p) {
      if (!grouped[p.tier]) grouped[p.tier] = [];
      grouped[p.tier].push(p);
    });
    var tiers = Object.keys(grouped);

    if (countEl) countEl.textContent = tiers.length + '个等级';

    if (tiers.length === 0) {
      container.innerHTML = '<div class="text-center text-txt2 py-4">暂无奖池配置</div>';
      return;
    }

    var tierConfig = {
      normal:  { icon: '🥉', color: '#848E9C', bg: 'rgba(132,142,156,.05)', border: 'rgba(132,142,156,.1)', label: '普通' },
      rare:    { icon: '🥈', color: '#4d8eff', bg: 'rgba(77,142,255,.05)', border: 'rgba(77,142,255,.1)', label: '稀有' },
      epic:    { icon: '🥇', color: '#a050ff', bg: 'rgba(160,80,255,.05)', border: 'rgba(160,80,255,.1)', label: '史诗' },
      legend:  { icon: '💎', color: '#F0B90B', bg: 'rgba(240,185,11,.05)', border: 'rgba(240,185,11,.1)', label: '传说' },
      supreme: { icon: '👑', color: '#F6465D', bg: 'rgba(246,70,93,.05)', border: 'rgba(246,70,93,.1)', label: '至尊' }
    };

    var tierOrder = ['normal', 'rare', 'epic', 'legend', 'supreme'];
    tiers.sort(function(a, b) { return tierOrder.indexOf(a) - tierOrder.indexOf(b); });

    container.innerHTML = '';

    // ===== 兑换剩余次数提示 =====
    if (remaining && (remaining.perUserLimit > 0 || remaining.totalLimit > 0)) {
      var tips = [];
      if (remaining.perUserLimit > 0) {
        var userLeft = remaining.perUserLimit - remaining.userUsedToday;
        tips.push('🎫 你今日还可抽奖 <b style="color:#F0B90B">' + userLeft + '</b> 次（共' + remaining.perUserLimit + '次）');
      }
      if (remaining.totalLimit > 0) {
        var totalLeft = remaining.totalLimit - remaining.totalUsedToday;
        var urgent = totalLeft <= 3 ? 'color:#F6465D;font-weight:bold' : 'color:#F0B90B';
        tips.push('📦 本店今日还可抽 <b style="' + urgent + '">' + totalLeft + '</b> 份（共' + remaining.totalLimit + '份）');
      }
      var banner = document.createElement('div');
      banner.style.cssText = 'background:rgba(240,185,11,.08);border:1px solid rgba(240,185,11,.2);border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:#F0B90B;line-height:1.6';
      banner.innerHTML = tips.join(' &nbsp;|&nbsp; ');
      container.appendChild(banner);
    }
    // ===== 剩余次数提示结束 =====

      tiers.forEach(function(tier) {
        var cfg = tierConfig[tier] || tierConfig.normal;
        var items = grouped[tier];
        var chipCost = items[0].chip_cost;
        var drawMode = items[0].draw_mode || 'probability';
        var isGuaranteed = drawMode === 'guaranteed';

        // 等级卡片（点击展开奖品列表）
        var tierCard = document.createElement('div');
        tierCard.style.cssText = 'background:' + cfg.bg + ';border:1px solid ' + cfg.border + ';border-radius:12px;padding:14px;margin-bottom:10px;cursor:pointer;transition:all 0.2s;position:relative';
        tierCard.innerHTML = 
          '<div class="flex items-center justify-between">' +
            '<div class="flex items-center gap-2">' +
              '<span style="font-size:22px">' + cfg.icon + '</span>' +
              '<div>' +
                '<div style="font-size:14px;font-weight:700;color:' + cfg.color + '">' + cfg.label + '奖池</div>' +
                '<div style="font-size:11px;color:#8c909f">' + items.length + '个奖品 · ' + (isGuaranteed ? '必中' : '概率中奖') + '</div>' +
              '</div>' +
            '</div>' +
            '<div style="text-align:right">' +
              '<span style="background:rgba(240,185,11,.15);color:#F0B90B;font-size:12px;font-weight:700;padding:5px 14px;border-radius:8px;display:inline-block;margin-bottom:4px">' + chipCost + ' 金豆</span>' +
              '<div style="font-size:10px;color:#8c909f">点击展开 ▼</div>' +
            '</div>' +
          '</div>';

        // 抽奖按钮
        var drawBtn = document.createElement('button');
        drawBtn.textContent = '🎰 抽奖';
        drawBtn.style.cssText = 'position:absolute;bottom:10px;right:12px;background:linear-gradient(135deg,#F0B90B,#F6465D);color:#fff;border:none;border-radius:20px;padding:6px 16px;font-size:12px;font-weight:700;cursor:pointer;z-index:10';
        drawBtn.addEventListener('click', function(e) {
          e.stopPropagation();
          e.preventDefault();
          openLotteryWheel(tier, items);
        });
        tierCard.appendChild(drawBtn);

        // 奖品列表（默认收起）
        var prizeList = document.createElement('div');
        prizeList.style.cssText = 'display:none;margin-top:10px;padding:8px 0 0 0;border-top:1px solid rgba(66,71,84,.1)';
        items.forEach(function(prize) {
          var name = prize.prize_name || '奖品';
          var desc = prize.discount_rate ? (prize.discount_rate * 10).toFixed(1) + '折' : (prize.prize_desc || (isGuaranteed ? '必中' : '概率'));
          var itemRow = document.createElement('div');
          itemRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:6px 4px;font-size:12px';
          itemRow.innerHTML = 
            '<span style="color:#dee2f2">🎁 ' + name + '</span>' +
            '<span style="color:#8c909f;font-size:11px">' + desc + '</span>';
          prizeList.appendChild(itemRow);
        });

        // 点击展开/收起奖品列表
        var expanded = false;
        tierCard.onclick = function(e) {
          if (e.target === drawBtn) return;
          expanded = !expanded;
          prizeList.style.display = expanded ? 'block' : 'none';
        };

        container.appendChild(tierCard);
        container.appendChild(prizeList);
      });

  }

  // 轮盘抽奖弹窗
  function openLotteryWheel(tier, items) {
    // ========== 创建遮罩 ==========
    var overlay = document.createElement('div');
    overlay.id = 'lotteryOverlay';
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.85);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center';

    // 弹窗容器
    var box = document.createElement('div');
    box.id = 'lotteryBox';
    box.style.cssText = 'background:#0e131e;border-radius:20px;padding:20px;text-align:center;max-width:340px;width:90%;position:relative;border:1px solid rgba(66,71,84,.3)';

    // 关闭按钮
    var closeBtn = document.createElement('div');
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'position:absolute;top:10px;right:14px;color:#8c909f;font-size:18px;cursor:pointer;z-index:10';
    closeBtn.onclick = function() { document.body.removeChild(overlay); };

    // 标题
    var title = document.createElement('div');
    title.textContent = '🎰 抽奖转盘';
    title.style.cssText = 'font-size:18px;font-weight:700;color:#F0B90B;margin-bottom:8px';

    // Canvas画轮盘
    var canvas = document.createElement('canvas');
    var size = Math.min(280, window.innerWidth * 0.75);
    canvas.width = size * 2;
    canvas.height = size * 2;
    canvas.style.cssText = 'width:' + size + 'px;height:' + size + 'px;margin:0 auto;display:block';

    // 抽奖按钮
    var spinBtn = document.createElement('button');
    spinBtn.textContent = '开始抽奖';
    spinBtn.style.cssText = 'margin-top:12px;background:linear-gradient(135deg,#F0B90B,#F6465D);color:#fff;border:none;border-radius:24px;padding:10px 36px;font-size:15px;font-weight:700;cursor:pointer;letter-spacing:2px';

    box.appendChild(closeBtn);
    box.appendChild(title);
    box.appendChild(canvas);
    box.appendChild(spinBtn);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    // ========== 轮盘绘制 ==========
    var ctx = canvas.getContext('2d');
    var cx = canvas.width / 2, cy = canvas.height / 2, radius = size * 0.85;
    var colors = ['#F0B90B', '#4d8eff', '#02C076', '#F6465D', '#a050ff', '#848E9C'];
    var labels = items.map(function(it) { return it.prize_name || '奖品'; });
    // 统一必中，不加空奖格
    var n = labels.length;
    var sliceAngle = (2 * Math.PI) / n;

    // 动态字体 + 文字截断（4字符）
    var fontSize = n > 6 ? 10 : n > 4 ? 12 : 14;
    labels = labels.map(function(l) { return l.length > 4 ? l.substring(0, 4) + '..' : l; });

    // 高亮闪烁状态
    var highlightIndex = -1;
    var highlightPhase = 0; // 0=off, 1=亮, 2=暗

    function drawWheel(rotation) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (var i = 0; i < n; i++) {
        var startAngle = rotation + i * sliceAngle - Math.PI / 2;
        var endAngle = startAngle + sliceAngle;

        // 扇形填充
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, startAngle, endAngle);
        ctx.closePath();

        // 高亮闪烁处理
        var isHighlight = (i === highlightIndex && highlightPhase === 1);
        ctx.fillStyle = isHighlight
          ? colors[i % colors.length] + 'cc'
          : colors[i % colors.length] + '44';
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,.4)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // 文字（clip 限制在扇形内）
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, radius, startAngle, endAngle);
        ctx.closePath();
        ctx.clip();
        ctx.translate(cx, cy);
        ctx.rotate(startAngle + sliceAngle / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff';
        ctx.font = 'bold ' + fontSize + 'px sans-serif';
        ctx.fillText(labels[i], radius * 0.6, 0);
        ctx.restore();
      }

      // 外圈装饰
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 4, 0, 2 * Math.PI);
      ctx.strokeStyle = 'rgba(240,185,11,.3)';
      ctx.lineWidth = 6;
      ctx.stroke();

      // 中心圆
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, 2 * Math.PI);
      var grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 24);
      grad.addColorStop(0, '#1a1f2e');
      grad.addColorStop(1, '#0e131e');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = '#F0B90B';
      ctx.lineWidth = 3;
      ctx.stroke();

      // 中心文字
      ctx.fillStyle = '#F0B90B';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('抽奖', cx, cy);
    }

    var currentRotation = 0;
    drawWheel(currentRotation);

    // ========== 中奖特效：粒子 ==========
    function spawnParticles() {
      var particleContainer = document.createElement('div');
      particleContainer.style.cssText = 'position:absolute;top:50%;left:50%;pointer-events:none;z-index:100';
      box.appendChild(particleContainer);

      var particleColors = ['#F0B90B', '#F6465D', '#02C076', '#4d8eff', '#a050ff', '#FF6B6B', '#FFD93D', '#6BCB77'];
      for (var p = 0; p < 8; p++) {
        var dot = document.createElement('div');
        var angle = (p / 8) * 2 * Math.PI;
        var dist = 60 + Math.random() * 40;
        var dx = Math.cos(angle) * dist;
        var dy = Math.sin(angle) * dist;
        var pColor = particleColors[p % particleColors.length];
        dot.style.cssText = 'position:absolute;width:8px;height:8px;border-radius:50%;background:' + pColor +
          ';left:-4px;top:-4px;transition:all 0.6s cubic-bezier(.25,.46,.45,.94);opacity:1;box-shadow:0 0 6px ' + pColor;
        particleContainer.appendChild(dot);
        // 触发动画（下一帧移动）
        (function(d, x, y) {
          requestAnimationFrame(function() {
            d.style.transform = 'translate(' + x + 'px,' + y + 'px)';
            d.style.opacity = '0';
          });
        })(dot, dx, dy);
      }
      setTimeout(function() {
        if (particleContainer.parentNode) particleContainer.parentNode.removeChild(particleContainer);
      }, 800);
    }

    // ========== 中奖特效：扇区闪烁 ==========
    function flashHighlight(winIndex, callback, finalAngle) {
      var flashCount = 0;
      var maxFlash = 6; // 3次亮暗 = 6次切换
      highlightIndex = winIndex;

      function doFlash() {
        if (flashCount >= maxFlash) {
          highlightPhase = 0;
          highlightIndex = -1;
          drawWheel(finalAngle);
          callback();
          return;
        }
        highlightPhase = (flashCount % 2 === 0) ? 1 : 2;
        drawWheel(finalAngle);
        flashCount++;
        setTimeout(doFlash, 150);
      }
      doFlash();
    }

    // ========== 中奖弹窗 ==========
    function showPrizeModal(prize) {
      var modal = document.createElement('div');
      modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.7);z-index:10001;display:flex;align-items:center;justify-content:center';
      modal.onclick = function() {
        document.body.removeChild(modal);
      };

      var card = document.createElement('div');
      card.style.cssText = 'background:linear-gradient(135deg,#1a1f2e,#0e131e);border:2px solid #F0B90B;border-radius:16px;padding:28px 24px;text-align:center;transform:scale(0.5);transition:transform 0.3s cubic-bezier(.34,1.56,.64,1);max-width:260px;width:85%';

      var icon = document.createElement('div');
      icon.textContent = '🎁';
      icon.style.cssText = 'font-size:48px;margin-bottom:12px';

      var label = document.createElement('div');
      label.textContent = '恭喜中奖！';
      label.style.cssText = 'font-size:16px;color:#8c909f;margin-bottom:8px';

      var name = document.createElement('div');
      name.textContent = prize.prize_name || '神秘奖品';
      name.style.cssText = 'font-size:20px;font-weight:700;color:#F0B90B;margin-bottom:16px';

      var tip = document.createElement('div');
      tip.textContent = '点击任意处关闭';
      tip.style.cssText = 'font-size:12px;color:#8c909f';

      card.appendChild(icon);
      card.appendChild(label);
      card.appendChild(name);
      card.appendChild(tip);
      modal.appendChild(card);
      document.body.appendChild(modal);

      // 缩放动画触发
      requestAnimationFrame(function() {
        card.style.transform = 'scale(1)';
      });
    }

    // ========== 停止震动效果 ==========
    function shakeContainer() {
      var lotBox = document.getElementById('lotteryBox');
      if (!lotBox) return;
      var shakeKeyframes = [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-3px)' },
        { transform: 'translateX(3px)' },
        { transform: 'translateX(-3px)' },
        { transform: 'translateX(3px)' },
        { transform: 'translateX(0)' }
      ];
      lotBox.animate(shakeKeyframes, { duration: 300, easing: 'ease-in-out' });
    }

    // ========== 三阶段旋转动画 ==========
    spinBtn.onclick = function() {
      spinBtn.disabled = true;
      spinBtn.textContent = '抽奖中...';
      spinBtn.style.opacity = '0.6';

      // 先调后端API拿结果，再根据结果播放动画
      var m = getSelectedMerchant();
      var realId = (m && m._realId) || selectedMerchantId;
      if (!realId) {
        spinBtn.disabled = false;
        spinBtn.textContent = '开始抽奖';
        spinBtn.style.opacity = '1';
        return;
      }

      API.drawPrize(realId, tier).then(function(res) {
        if (res.code !== 0) {
          spinBtn.disabled = false;
          spinBtn.textContent = '开始抽奖';
          spinBtn.style.opacity = '1';
          if (res.msg) {
            // 在弹窗内显示红色错误提示，避免被遮挡
            var errEl = document.createElement('div');
            errEl.textContent = res.msg;
            errEl.style.cssText = 'color:#F6465D;font-size:13px;margin-top:8px;text-align:center';
            box.appendChild(errEl);
            setTimeout(function(){ if(errEl.parentNode) errEl.remove(); }, 3000);
          }
          return;
        }

        // 后端返回的中奖索引
        var winIndex = res.data.prize_index;
        // 容错：索引无效时随机选一个
        if (typeof winIndex !== 'number' || winIndex < 0 || winIndex >= n) {
          winIndex = Math.floor(Math.random() * n);
        }
        // 确保索引在有效范围内
        if (winIndex >= n) winIndex = winIndex % n;

        // 根据中奖索引计算停止角度
        var targetMidAngle = winIndex * sliceAngle + sliceAngle / 2;
        var targetAngle = (2 * Math.PI - targetMidAngle) % (2 * Math.PI);
        var totalRotation = (5 + Math.random() * 3) * 2 * Math.PI + targetAngle;

        var startTime = Date.now();
        var startRotation = currentRotation;
        // 三阶段：加速1s → 匀速1.5s → 减速2s = 总4.5s
        var accelDur = 1000;
        var cruiseDur = 1500;
        var decelDur = 2000;
        var totalDur = accelDur + cruiseDur + decelDur;

        // 三阶段分配旋转量
        var accelRotation = totalRotation * 0.15;
        var cruiseRotation = totalRotation * 0.55;
        var decelRotation = totalRotation * 0.30;

        function animate() {
          var elapsed = Date.now() - startTime;
          var progress = Math.min(elapsed / totalDur, 1);
          var delta;

          if (elapsed < accelDur) {
            // 加速阶段：ease-in（二次方）
            var t = elapsed / accelDur;
            delta = accelRotation * t * t;
          } else if (elapsed < accelDur + cruiseDur) {
            // 匀速阶段
            var t2 = (elapsed - accelDur) / cruiseDur;
            delta = accelRotation + cruiseRotation * t2;
          } else {
            // 减速阶段：ease-out（三次方）
            var t3 = Math.min((elapsed - accelDur - cruiseDur) / decelDur, 1);
            var ease3 = 1 - Math.pow(1 - t3, 3);
            delta = accelRotation + cruiseRotation + decelRotation * ease3;
          }

          currentRotation = startRotation + delta;
          drawWheel(currentRotation);

          if (progress < 1) {
            requestAnimationFrame(animate);
          } else {
            // 旋转结束 → 精确对齐 + 震动 + 闪烁 + 粒子 + 弹窗
            // 计算指针正对的中奖扇区角度（指针在12点钟方向= -π/2）
            var finalAngle = -(winIndex * sliceAngle + sliceAngle / 2) - Math.PI / 2;
            currentRotation = finalAngle;
            drawWheel(currentRotation);

            shakeContainer();
            flashHighlight(winIndex, function() {
              spawnParticles();
              var prize = items[winIndex] || { prize_name: res.data.coupon.prize_name };
              showPrizeModal(prize);

              // 刷新用户数据和兑换券
              refreshUserFromAPI().then(function() { updateHomeChips(); });
              refreshCouponsFromAPI().then(function() { renderCouponList(); });

              // 自动关闭转盘
              setTimeout(function() {
                if (document.getElementById('lotteryOverlay')) {
                  document.body.removeChild(overlay);
                }
              }, 2500);
            }, finalAngle);
          }
        }
        requestAnimationFrame(animate);
      }).catch(function() {
        spinBtn.disabled = false;
        spinBtn.textContent = '开始抽奖';
        spinBtn.style.opacity = '1';
        showAppToast('网络错误', '请检查连接后重试');
      });
    };
  }

  function renderCouponList() {
    var container = document.getElementById('couponList');
    var countEl = document.getElementById('couponCount');
    if (!container) return;
    var active = cachedCoupons.filter(function (c) { return c.status === 'active' || c.status === 'unused' || !c.status; });
    if (countEl) countEl.textContent = active.length + ' 张可用';
    if (cachedCoupons.length === 0) {
      container.innerHTML = '<div class="text-center text-txt2 py-4">暂无兑换券</div>';
      return;
    }
    container.innerHTML = cachedCoupons.map(function (c) {
      var isPending = c.status === 'pending_verify';
      var expired = c.status === 'expired' || c.status === 'used';
      var couponName = c.prize_name || c.name || c.title || '优惠券';
      var expireDate = c.expires_at || c.expire_at || c.expiry || '--';

      // 状态文本和样式
      var statusHtml;
      if (isPending) {
        statusHtml = '<span style="background:rgba(240,185,11,.1);color:#F0B90B;font-size:11px;font-weight:700;padding:5px 14px;border-radius:6px;border:1px solid rgba(240,185,11,.25)">⏳ 待核销</span>';
      } else if (expired) {
        statusHtml = '<span class="text-txt3" style="font-size:11px">' + (c.status === 'used' ? '已使用' : '已失效') + '</span>';
      } else {
        statusHtml = '<button style="background:rgba(2,192,118,.1);color:#02C076;font-size:11px;font-weight:700;padding:5px 14px;border-radius:6px;border:1px solid rgba(2,192,118,.25);cursor:pointer" onclick="useCoupon(\'' + c.id + '\',\'' + couponName.replace(/'/g, "\\'") + '\',\'' + (c.merchant_id || '') + '\')">使用</button>';
      }

      var descText;
      if (isPending) {
        var remainMs = c.redeem_code_expires_at ? (new Date(c.redeem_code_expires_at).getTime() - Date.now()) : 0;
        if (remainMs > 0) {
          var sec = Math.ceil(remainMs / 1000);
          descText = '核销码 ' + c.redeem_code + ' · 剩余' + sec + '秒';
        } else {
          descText = '核销码已过期，可重新使用';
        }
      } else {
        descText = expired ? (c.status === 'used' ? '已使用' : '已过期') : '有效期至 ' + expireDate;
      }

      return '<div class="coupon-card mb-2' + (expired ? ' opacity-50' : '') + (isPending ? '' : '') + '">' +
        '<div class="flex justify-between items-center">' +
          '<div><div style="font-size:13px;font-weight:700">' + (c.merchant_name || '商家') + ' · ' + couponName + '</div>' +
          '<div class="text-txt2" style="font-size:11px;margin-top:2px">' + descText + '</div></div>' +
          statusHtml +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderRankingList() {
    var container = document.getElementById('rankingList');
    if (!container) return;
    if (cachedRanking.length === 0) {
      container.innerHTML = '<div class="text-center text-txt2 py-4">暂无排行数据</div>';
      return;
    }
    var medals = ['🥇', '🥈', '🥉'];
    container.innerHTML = '<div class="flex gap-3 mb-3">' +
      cachedRanking.slice(0, 3).map(function (r, i) {
        return '<div style="flex:1;text-align:center;background:#0e131e;border-radius:10px;padding:12px 6px;order:' + (i === 0 ? 2 : i === 1 ? 1 : 3) + '">' +
          '<div style="font-size:' + (24 - i * 3) + 'px">' + medals[i] + '</div>' +
          '<div style="font-size:12px;font-weight:700;margin-top:4px">' + (r.nickname || '玩家') + '</div>' +
          '<div class="text-up" style="font-size:11px;font-weight:700">+' + (r.chips || r.pnl || 0).toLocaleString() + '</div>' +
        '</div>';
      }).join('') +
    '</div>';
  }

  var cachedTasks = [];
  var completedTaskCount = 0;

  function renderTaskList() {
    var container = document.getElementById('taskList');
    if (!container) return;

    // 先从后端获取任务状态
    API.getTasks().then(function (res) {
      if (res.code === 0 && res.data) {
        cachedTasks = res.data;
      }
      renderTaskListUI();
    }).catch(function () {
      renderTaskListUI();
    });
  }

  function renderTaskListUI() {
    var container = document.getElementById('taskList');
    if (!container) return;
    completedTaskCount = 0;
    container.innerHTML = TASKS.map(function (t, idx) {
      // 从后端任务状态匹配
      var serverTask = cachedTasks.find(function (st) { return st.key === t.id; });
      var done = serverTask ? serverTask.completed : false;
      // 前端简单判断：如果有竞猜历史，trade任务完成
      if (!done && t.id === 'trade' && cachedHistory.length > 0) done = true;
      if (done) completedTaskCount++;
      return '<div class="flex justify-between items-center" style="padding:10px 0;border-bottom:1px solid rgba(66,71,84,.1)">' +
        '<div class="flex items-center gap-3"><div style="width:36px;height:36px;border-radius:10px;background:' + t.color + '15;display:flex;align-items:center;justify-content:center;font-size:18px">' + t.icon + '</div>' +
        '<div><div style="font-size:13px;font-weight:600">' + t.name + '</div><div class="text-txt2" style="font-size:11px">奖励 +' + t.reward + ' 金豆</div></div></div>' +
        (done ? '<span style="background:rgba(2,192,118,.1);color:#02C076;font-size:11px;font-weight:700;padding:4px 12px;border-radius:6px">已完成 ✓</span>' :
          '<span style="background:rgba(240,185,11,.1);color:#F0B90B;font-size:11px;font-weight:700;padding:4px 12px;border-radius:6px;border:1px solid rgba(240,185,11,.25);cursor:pointer" onclick="claimTaskReward(\'' + t.id + '\',' + t.reward + ')">领取</span>') +
      '</div>';
    }).join('');
    var progressEl = document.getElementById('taskProgress');
    if (progressEl) progressEl.textContent = '今日 ' + completedTaskCount + '/' + TASKS.length + ' 已完成';
  }

  window.claimTaskReward = function (taskKey, reward) {
    API.claimTask(taskKey).then(function (res) {
      if (res.code === 0) {
        toast('领取成功！+' + reward + '金豆 +' + (res.data && res.data.xp_earned || 0) + 'XP');
        renderTaskList();
        refreshUserFromAPI().then(function () { updateHomeChips(); updateXPDisplay(); });
      } else {
        toast(res.msg || '领取失败');
      }
    }).catch(function () { toast('领取异常'); });
  };

  function renderAchieveGrid() {
    var container = document.getElementById('achieveGrid');
    if (!container) return;
    var unlocked = 0;
    container.innerHTML = ACHIEVEMENTS.map(function (a) {
      var done = false;
      if (done) unlocked++;
      if (done) {
        return '<div style="text-align:center">' +
          '<div style="width:48px;height:48px;border-radius:50%;background:linear-gradient(135deg,' + a.color + ',' + a.color + 'cc);display:flex;align-items:center;justify-content:center;font-size:22px;margin:0 auto 4px">' + a.icon + '</div>' +
          '<div style="font-size:10px;font-weight:600">' + a.name + '</div>' +
        '</div>';
      }
      return '<div style="text-align:center">' +
        '<div style="width:48px;height:48px;border-radius:50%;background:#252a36;display:flex;align-items:center;justify-content:center;font-size:18px;margin:0 auto 4px;color:#424754">?</div>' +
        '<div class="text-txt3" style="font-size:10px">' + a.name + '</div>' +
      '</div>';
    }).join('');
    var progressEl = document.getElementById('achieveProgress');
    if (progressEl) progressEl.textContent = '已解锁 ' + unlocked + '/' + ACHIEVEMENTS.length;
  }

  // ===== 个人中心 =====
  function refreshProfilePage() {
    refreshUserFromAPI().then(function (u) {
      if (!u) return;
      document.getElementById('profileName').textContent = u.nickname || u.phone || '--';
      document.getElementById('profileBio').textContent = u.bio || '这家店一般般，但热度波动很刺激 😏';
      document.getElementById('profileChips').textContent = (u.chips || 0).toLocaleString();
      var activeCoupons = cachedCoupons.filter(function (c) { return c.status === 'active' || !c.status; });
      document.getElementById('profileCoupons').textContent = activeCoupons.length;
      document.getElementById('profilePnl').textContent = (u.total_pnl || 0) >= 0 ? '+' + (u.total_pnl || 0).toLocaleString() : (u.total_pnl || 0).toLocaleString();
      document.getElementById('profilePnl').className = (u.total_pnl || 0) >= 0 ? 'text-up' : 'text-dn';
      if (u.total_pnl || 0 >= 0) document.getElementById('profilePnl').style.fontSize = '18px';

      // 等级
      var exp = u.xp || u.exp || u.experience || 0;
      var lvl = calcUserLevel(exp);
      document.getElementById('levelBadge').textContent = 'Lv.' + lvl;
      document.getElementById('levelName').textContent = USER_LEVEL_NAMES[lvl] || '玩家';
      var curExp = USER_LEVEL_EXP[lvl] || 0;
      var nextExp = USER_LEVEL_EXP[lvl + 1] || curExp + 1000;
      document.getElementById('xpProgress').textContent = (exp - curExp) + ' / ' + (nextExp - curExp) + ' XP';
      var pct = lvl >= 12 ? 100 : Math.min(100, ((exp - curExp) / (nextExp - curExp)) * 100);
      document.getElementById('xpBar').style.width = pct + '%';
      document.getElementById('xpHint').textContent = '再获得 ' + (nextExp - exp) + ' 经验升至 Lv.' + (lvl + 1) + ' · 竞猜每次+10XP · 评价每次+5XP';

      // 竞猜统计
      refreshPositionsFromAPI().then(function () {
        refreshHistoryFromAPI().then(function () {
          var totalTrades = cachedHistory.length;
          var wins = cachedHistory.filter(function (h) { return (h.pnl || h.profit || 0) > 0; }).length;
          var winRate = totalTrades > 0 ? Math.round(wins / totalTrades * 100) : 0;
          var maxWin = 0, maxLoss = 0;
          cachedHistory.forEach(function (h) {
            var pnl = h.pnl || h.profit || 0;
            if (pnl > maxWin) maxWin = pnl;
            if (pnl < maxLoss) maxLoss = pnl;
          });
          document.getElementById('statTotalTrades').textContent = totalTrades;
          document.getElementById('statWinRate').textContent = winRate + '%';
          document.getElementById('statMaxWin').textContent = '+' + fmt(maxWin);
          document.getElementById('statMaxLoss').textContent = fmt(maxLoss);
        });
      });

      // ===== 个人中心帮助按钮（只添加一次） =====
      if (!window._profileHelpAdded) {
        // 15. 等级/经验条旁
        var levelBadge = document.getElementById('levelBadge');
        if (levelBadge && levelBadge.parentElement && !levelBadge.parentElement.querySelector('.help-icon-level')) {
          var hLevel = createHelpIcon('profile_level');
          hLevel.className = 'help-icon-level';
          levelBadge.parentElement.appendChild(hLevel);
        }

        // 16. 竞猜统计标题旁
        var statSection = document.getElementById('statTotalTrades');
        if (statSection) {
          var statCard = statSection.closest('.grid');
          if (statCard && statCard.parentElement && !statCard.parentElement.querySelector('.help-icon-stats')) {
            var hStats = createHelpIcon('profile_stats');
            hStats.className = 'help-icon-stats';
            // 找到"📊 竞猜统计"标题并附加
            var statTitle = statCard.parentElement.querySelector('div[style*="font-weight:700"]');
            if (statTitle) statTitle.appendChild(hStats);
            else statCard.parentElement.appendChild(hStats);
          }
        }

        // 17. 退出登录按钮旁
        var logoutBtn = document.querySelector('#page-home button[onclick*="doLogout"]');
        if (logoutBtn && !logoutBtn.parentElement.querySelector('.help-icon-logout')) {
          var hLogout = createHelpIcon('profile_logout');
          hLogout.className = 'help-icon-logout';
          logoutBtn.parentElement.appendChild(hLogout);
        }

        window._profileHelpAdded = true;
      }
    });
  }

  function updateHomeChips() {
    var u = cachedUser || API.getLocalUser();
    var badge = document.getElementById('homeChipBadge');
    var chips = document.getElementById('homeChips');
    if (u && badge && chips) {
      badge.style.display = 'inline-flex';
      chips.textContent = (u.chips || 0).toLocaleString();
    }
  }

  // 更新XP等级显示（竞猜/领奖后调用）
  function updateXPDisplay() {
    var u = cachedUser || API.getLocalUser();
    if (!u) return;
    var exp = u.exp || u.xp || 0;
    var lvl = calcUserLevel(exp);
    var curExp = USER_LEVEL_EXP[lvl] || 0;
    var nextExp = USER_LEVEL_EXP[lvl + 1] || curExp + 100;
    var xpEl = document.getElementById('xpProgress');
    var barEl = document.getElementById('xpBar');
    var lvlBadge = document.getElementById('levelBadge');
    var lvlName = document.getElementById('levelName');
    var xpHint = document.getElementById('xpHint');
    if (xpEl) xpEl.textContent = (exp - curExp) + ' / ' + (nextExp - curExp) + ' XP';
    if (barEl) barEl.style.width = Math.min(100, ((exp - curExp) / (nextExp - curExp)) * 100) + '%';
    if (lvlBadge) lvlBadge.textContent = 'Lv.' + lvl;
    if (lvlName) lvlName.textContent = USER_LEVEL_NAMES[lvl] || '玩家';
    if (xpHint) xpHint.textContent = '再获得 ' + (nextExp - exp) + ' 经验升至 Lv.' + (lvl + 1) + ' · 竞猜每次+10XP · 评价每次+5XP';
  }

  // ===== 评价 =====
  window.openReviewModal = function () {
    document.getElementById('reviewModal').style.display = 'flex';
    userRating = 0;
    updateRatingStars();
  };
  window.closeReviewModal = function () {
    document.getElementById('reviewModal').style.display = 'none';
  };
  window.setRating = function (r) {
    userRating = r;
    updateRatingStars();
  };
  function updateRatingStars() {
    var stars = document.getElementById('ratingStars');
    if (!stars) return;
    var spans = stars.querySelectorAll('span');
    spans.forEach(function (s, i) {
      s.style.opacity = i < userRating ? '1' : '0.3';
    });
  }
  window.submitReview = function () {
    if (userRating === 0) { toast('请选择评分'); return; }
    if (!selectedMerchantId) { toast('请先选择商家'); return; }
    var m = getSelectedMerchant();
    var realMerchantId = (m && m._realId) || selectedMerchantId;
    var text = (document.getElementById('reviewText') || {}).value || '';
    API.submitReview(realMerchantId, userRating, text).then(function (res) {
      if (res.code === 0) {
        toast('评价提交成功！⭐' + userRating + '星');
        closeReviewModal();
        // 刷新评价列表
        loadAndRenderReviews(selectedMerchantId);
      } else {
        toast(res.msg || '评价失败');
      }
    }).catch(function () { toast('评价提交异常'); });
  };

  // 加载并渲染评价列表
  function loadAndRenderReviews(merchantId) {
    var m = cachedMerchants.find(function(x) { return x.id == merchantId; });
    var realId = (m && m._realId) || merchantId;
    API.getReviews(realId, { pageSize: 20 }).then(function (res) {
      if (res.code === 0 && res.data && res.data.list) {
        var reviews = res.data.list;
        renderReviewList('reviewList', 'reviewCount', reviews);
        renderReviewList('merchantReviewList', 'merchantReviewCount', reviews);
      }
    });
  }

  function renderReviewList(containerId, countId, reviews) {
    var container = document.getElementById(containerId);
    var countEl = document.getElementById(countId);
    if (!container) return;
    if (countEl) countEl.textContent = (reviews ? reviews.length : 0) + ' 条';
    if (!reviews || reviews.length === 0) {
      container.innerHTML = '<div class="text-center text-txt2 py-4">暂无评价，成为第一个评价者吧！</div>';
      return;
    }
    container.innerHTML = reviews.map(function (r) {
      var stars = '';
      for (var i = 0; i < 5; i++) {
        stars += i < r.rating ? '⭐' : '☆';
      }
      var dateStr = r.created_at ? r.created_at.substring(0, 10) : '';
      return '<div style="padding:10px 0;border-bottom:1px solid rgba(66,71,84,.1)">' +
        '<div class="flex justify-between items-center mb-1">' +
          '<div class="flex items-center gap-2">' +
            '<div style="width:28px;height:28px;border-radius:50%;background:linear-gradient(135deg,#4d8eff,#a050ff);display:flex;align-items:center;justify-content:center;font-size:12px">' + (r.nickname || '匿').charAt(0) + '</div>' +
            '<span class="text-txt text-sm font-semibold">' + (r.nickname || '匿名用户') + '</span>' +
          '</div>' +
          '<span class="text-txt3" style="font-size:10px">' + dateStr + '</span>' +
        '</div>' +
        '<div style="font-size:11px;margin-bottom:4px">' + stars + '</div>' +
        '<div class="text-txt3" style="font-size:12px;line-height:1.5">' + (r.content || '用户未留下评价') + '</div>' +
      '</div>';
    }).join('');
  }

  // ===== 收藏/分享（占位） =====
  window.toggleFavorite = function () { showAppToast('收藏', '该功能正在开发中，敬请期待！'); };
  window.shareMerchant = function () { showAppToast('分享', '该功能正在开发中，敬请期待！'); };

  // ===== 跳转商家端 =====
  window.goToMerchant = function () {
    var playerToken = localStorage.getItem('player_token');
    if (playerToken) {
      // 已登录玩家 → 弹窗提示
      var overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.7);z-index:9999;display:flex;align-items:center;justify-content:center;';
      overlay.innerHTML =
        '<div style="background:#1a1f2e;border:1px solid rgba(255,215,0,0.3);border-radius:12px;padding:24px;max-width:320px;text-align:center;">' +
          '<div style="font-size:1.1rem;color:#ffd700;margin-bottom:12px;">⚠️ 提示</div>' +
          '<div style="color:rgba(255,255,255,0.8);font-size:0.9rem;margin-bottom:8px;">您当前已登录玩家账号</div>' +
          '<div style="color:rgba(255,255,255,0.5);font-size:0.8rem;margin-bottom:16px;">商家端需要使用独立账号，请先退出或在浏览器中打开新页面</div>' +
          '<button id="gm-cancel" style="background:rgba(255,255,255,0.1);color:#fff;border:1px solid rgba(255,255,255,0.2);padding:8px 20px;border-radius:6px;margin-right:8px;cursor:pointer;">取消</button>' +
          '<button id="gm-go" style="background:#ffd700;color:#000;border:none;padding:8px 20px;border-radius:6px;font-weight:600;cursor:pointer;">前往商家端</button>' +
        '</div>';
      document.body.appendChild(overlay);
      overlay.querySelector('#gm-cancel').onclick = function () { overlay.remove(); };
      overlay.querySelector('#gm-go').onclick = function () { location.href = '/merchant'; };
      overlay.addEventListener('click', function (e) { if (e.target === overlay) overlay.remove(); });
      return;
    }
    // 未登录 → 直接跳转
    window.location.href = '/merchant';
  };

  // ===== 登录/注册 =====
  function showLoginModal() {
    document.getElementById('loginModal').style.display = 'flex';
    document.getElementById('loginForm').style.display = 'block';
    document.getElementById('registerForm').style.display = 'none';
  }
  window.hideLoginModal = function () { document.getElementById('loginModal').style.display = 'none'; };
  window.showRegisterForm = function () { document.getElementById('loginForm').style.display = 'none'; document.getElementById('registerForm').style.display = 'block'; };
  window.showLoginForm = function () { document.getElementById('loginForm').style.display = 'block'; document.getElementById('registerForm').style.display = 'none'; };

  window.doLogin = function () {
    var phone = document.getElementById('loginPhone').value;
    var pwd = document.getElementById('loginPassword').value;
    if (!phone || !pwd) { toast('请输入手机号和密码'); return; }
    API.login(phone, pwd, '').then(function (res) {
      if (res.code === 0) {
        toast('登录成功！');
        hideLoginModal();
        handleRefParam(); // 处理 ref 参数（扫码自动关注商家）
        handlePendingShop(); // 处理钩子页挂起的商家跳转
      } else {
        toast(res.msg || '登录失败');
      }
    }).catch(function () { toast('登录异常'); });
  };

  window.doRegister = function () {
    var phone = document.getElementById('regPhone').value;
    var nick = document.getElementById('regNickname').value;
    var pwd = document.getElementById('regPassword').value;
    var code = document.getElementById('regInviteCode').value.trim().toUpperCase();
    if (!phone || !pwd) { toast('请填写完整信息'); return; }
    if (!code) { toast('请输入邀请码'); return; }
    if (!document.getElementById('agreeCheckbox').checked) { toast('请先阅读并同意用户协议和隐私政策'); return; }
    API.register(phone, pwd, nick, 'player', code).then(function (res) {
      if (res.code === 0) {
        toast('注册成功！');
        hideLoginModal();
        handleRefParam(); // 处理 ref 参数（扫码自动关注商家）
        handlePendingShop(); // 处理钩子页挂起的商家跳转
      } else {
        toast(res.msg || '注册失败');
      }
    }).catch(function () { toast('注册异常'); });
  };

  window.doLogout = function () {
    API.logout();
    API.disconnectWS();
    cachedUser = null;
    cachedPositions = [];
    cachedHistory = [];
    cachedCoupons = [];
    cachedRanking = [];
    selectedMerchantId = null;
    // 重置页面状态
    switchPage('home');
    // 显示登录模态框
    document.getElementById('loginModal').style.display = 'flex';
    document.getElementById('loginForm').style.display = 'block';
    document.getElementById('registerForm').style.display = 'none';
    // 清空输入
    document.getElementById('loginPhone').value = '';
    document.getElementById('loginPassword').value = '';
    toast('已退出登录');
  };

  // ===== 处理 ref 参数：扫码后自动关注商家 =====
  function handleRefParam() {
    var refParam = new URLSearchParams(window.location.search).get('ref');
    if (refParam) {
      // TODO: 后端暂无关注商家接口，先记录 ref 到 localStorage，后续接口上线后自动关注
      try { localStorage.setItem('pending_follow_merchant', refParam); } catch (e) {}
      console.log('已记录推荐商家ID:', refParam, '，待关注接口上线后自动关注');
    }
  }

  // ===== 处理钩子页挂起的商家跳转 =====
  function handlePendingShop() {
    var pendingShopId = null;
    try { pendingShopId = sessionStorage.getItem('pendingShopId'); } catch (e) {}
    if (pendingShopId) {
      // 先清除标记
      try { sessionStorage.removeItem('pendingShopId'); } catch (e) {}
      // 加载商家数据并跳转
      refreshMerchantsFromAPI().then(function () {
        selectMerchant(pendingShopId);
        // 恢复底部导航栏（switchPage('detail') 内部会隐藏全局导航，显示详情底部）
      });
      landingMerchant = null; // 清除钩子页引用
    } else {
      // 无挂起商家，走正常登录流程
      initAfterLogin();
    }
  }

  // ===== 初始化 =====
  function initAfterLogin() {
    Promise.all([
      refreshMerchantsFromAPI(),
      refreshPositionsFromAPI(),
      refreshUserFromAPI()
    ]).then(function () {
      renderFeatured();
      renderMerchantListHome();
      renderPositionList();
      updateHomeChips();
    });
    refreshCouponsFromAPI();
    refreshRankingFromAPI();
    startPolling();
  }

  function startPolling() {
    setInterval(function () {
      refreshPositionsFromAPI().then(function () {
        if (currentPage === 'detail' || currentPage === 'me') renderPositionList();
      });
    }, 10000);
    setInterval(function () {
      refreshUserFromAPI().then(function () { updateHomeChips(); });
    }, 30000);
    setInterval(function () {
      refreshMerchantsFromAPI().then(function () {
        if (currentPage === 'home') { renderFeatured(); renderMerchantListHome(); }
      });
    }, 60000);
    // 每30秒刷新兑换券列表（同步后端 unused→expired 状态变化）
    setInterval(function () {
      refreshCouponsFromAPI().then(function () {
        if (currentPage === 'me') renderCouponList();
      });
    }, 30000);
  }

  // ===== 钩子页（Landing Page）=====
  var landingMerchant = null; // 钩子页正在展示的商家对象
  var landingChartInstance = null; // 钩子页独立的 K 线图实例

  function showLandingLoading() {
    var old = document.getElementById('landingLoadingMask');
    if (old) return;
    var mask = document.createElement('div');
    mask.id = 'landingLoadingMask';
    mask.className = 'landing-loading';
    mask.innerHTML = '<div class="landing-spinner"></div>';
    document.body.appendChild(mask);
  }
  function hideLandingLoading() {
    var mask = document.getElementById('landingLoadingMask');
    if (mask) mask.remove();
  }

  function showLandingPage(merchant) {
    landingMerchant = merchant;
    // 隐藏其他页面
    document.querySelectorAll('.page').forEach(function (p) { p.classList.remove('active'); });
    // 隐藏底部导航
    document.getElementById('globalNav').style.display = 'none';
    document.getElementById('detailBottom').style.display = 'none';
    // 显示钩子页
    var landing = document.getElementById('page-landing');
    landing.classList.add('active');

    // 填充商家数据
    document.getElementById('landingMerchantName').textContent = merchant.name;
    var score = merchant.reputation_score || merchant.reputation || 0;
    document.getElementById('landingScore').textContent = fmt(score, 1);

    var isUp = merchant.change >= 0;
    var changeEl = document.getElementById('landingChange');
    changeEl.textContent = (isUp ? '+' : '') + fmt(merchant.change) + '%';
    changeEl.style.color = isUp ? '#02C076' : '#F6465D';

    if (merchant.verified) {
      document.getElementById('landingVerifyBadge').style.display = 'block';
      document.getElementById('landingHotBadge').style.display = 'none';
    } else {
      document.getElementById('landingVerifyBadge').style.display = 'none';
      document.getElementById('landingHotBadge').style.display = 'block';
    }

    // 渲染钩子页 K 线图
    renderLandingKline(merchant);
  }

  // ===== 钩子页 K 线图 =====
  function renderLandingKline(merchant) {
    var chartDom = document.getElementById('landingKlineChart');
    if (!chartDom) return;

    // 销毁旧实例
    if (landingChartInstance && !landingChartInstance.isDisposed()) {
      landingChartInstance.dispose();
      landingChartInstance = null;
    }

    landingChartInstance = echarts.init(chartDom, 'dark', { renderer: 'canvas' });

    var basePrice = merchant.reputation_score || merchant.reputation || 5000;

    // 用模拟数据快速渲染（复用详情页的 generateMockKline，但固定 daily 周期）
    var savedPeriod = currentPeriod;
    currentPeriod = 'daily';
    var mockData = generateMockKline(basePrice, 30);
    currentPeriod = savedPeriod;

    // 最后一根对齐实时价格
    if (mockData.length > 0) {
      var last = mockData[mockData.length - 1];
      last.close = basePrice;
      last.high = Math.max(last.high, basePrice);
      last.low = Math.min(last.low, basePrice);
      last.value = basePrice;
    }

    setLandingKlineOption(mockData, basePrice);

    // 异步获取真实 K 线数据
    fetchKlineFromAPI(merchant.id, 'daily', 60).then(function (apiData) {
      if (apiData && apiData.length > 0 && landingMerchant && landingMerchant.id === merchant.id) {
        if (apiData.length > 0) {
          var lastApi = apiData[apiData.length - 1];
          lastApi.close = basePrice;
          lastApi.high = Math.max(lastApi.high, basePrice);
          lastApi.low = Math.min(lastApi.low, basePrice);
          lastApi.value = basePrice;
        }
        setLandingKlineOption(apiData, basePrice);
      }
    });
  }

  function setLandingKlineOption(data, currentPrice) {
    if (!landingChartInstance || landingChartInstance.isDisposed()) return;

    var labels = data.map(function (x, idx) {
      if (x.date && x.date !== 'undefined') return x.date;
      var d = new Date();
      d.setDate(d.getDate() - (data.length - 1 - idx));
      return (d.getMonth() + 1) + '/' + d.getDate();
    });

    var markLineConfig = {};
    if (currentPrice) {
      markLineConfig = {
        silent: true, symbol: 'none',
        lineStyle: { color: '#F0B90B', type: 'dashed', width: 1 },
        label: {
          show: true, position: 'insideEndTop', formatter: fmt(currentPrice),
          color: '#F0B90B', fontSize: 10, fontWeight: 'bold',
          backgroundColor: 'rgba(11,13,20,0.85)', padding: [2, 4], borderRadius: 2
        },
        data: [{ yAxis: currentPrice }]
      };
    }

    landingChartInstance.setOption({
      animation: false,
      backgroundColor: 'transparent',
      grid: [{ left: 44, right: 12, top: 12, height: '58%' }, { left: 44, right: 12, top: '76%', height: '16%' }],
      xAxis: [
        { type: 'category', data: labels, axisLine: { lineStyle: { color: '#424754' } }, axisLabel: { color: '#8c909f', fontSize: 9 }, splitLine: { show: false }, gridIndex: 0 },
        { type: 'category', data: labels, axisLine: { show: false }, axisLabel: { show: false }, splitLine: { show: false }, gridIndex: 1 }
      ],
      yAxis: [
        { scale: true, axisLine: { show: false }, axisLabel: { color: '#8c909f', fontSize: 9 }, splitLine: { lineStyle: { color: 'rgba(66,71,84,0.25)' } }, gridIndex: 0 },
        { scale: true, axisLine: { show: false }, axisLabel: { show: false }, splitLine: { show: false }, gridIndex: 1 }
      ],
      dataZoom: [{ type: 'inside', xAxisIndex: [0, 1], start: 40, end: 100 }],
      tooltip: { trigger: 'axis', backgroundColor: '#1b202b', borderColor: '#424754', textStyle: { color: '#dee2f2', fontSize: 11 } },
      series: [
        {
          name: 'K线', type: 'candlestick',
          data: data.map(function (x) { return [x.open, x.close, x.low, x.high]; }),
          itemStyle: { color: '#02C076', color0: '#F6465D', borderColor: '#02C076', borderColor0: '#F6465D' },
          markLine: markLineConfig
        },
        {
          name: '成交量', type: 'bar', data: data.map(function (x) { return x.volume || 0; }),
          xAxisIndex: 1, yAxisIndex: 1, barWidth: 5,
          itemStyle: {
            color: function (p) {
              return data[p.dataIndex].close >= data[p.dataIndex].open ? 'rgba(2,192,118,0.4)' : 'rgba(246,70,93,0.4)';
            }
          }
        }
      ]
    });
  }

  function handleShopParam() {
    var params = new URLSearchParams(window.location.search);
    var shopId = params.get('shop');
    if (!shopId) return false; // 没有 shop 参数，走正常流程

    showLandingLoading();

    // 先加载商家列表（公开接口，不需要 token）
    return API.getMerchantList().then(function (res) {
      hideLandingLoading();
      if (res.code !== 0) {
        // API 失败，降级到正常首页
        return false;
      }
      var list = res.data.list || [];
      var merchant = null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].id == shopId) { merchant = list[i]; break; }
      }
      if (!merchant) {
        // 商家不存在，降级到正常首页
        return false;
      }

      // 缓存商家数据
      refreshMerchantsFromAPI(); // 异步预热缓存，不阻塞

      if (API.isLoggedIn()) {
        // 已登录：直接进商家详情页
        selectMerchant(merchant.id);
        return true;
      } else {
        // 未登录：显示钩子页
        // 将后端数据转为前端统一格式
        var m = {
          id: merchant.id,
          name: merchant.name,
          reputation: merchant.reputation || merchant.popularity || 0,
          reputation_score: merchant.reputation_score || merchant.reputation || merchant.popularity || 0,
          change: merchant.change !== undefined ? merchant.change : (Math.random() - 0.5) * 10,
          verified: merchant.verified || merchant.is_verified || false,
          status: merchant.status || 'approved'
        };
        showLandingPage(m);
        return true;
      }
    }).catch(function () {
      hideLandingLoading();
      return false; // 降级到正常首页
    });
  }

  function onLandingAction(direction) {
    if (!landingMerchant) return;
    // 存储挂起的商家ID
    try { sessionStorage.setItem('pendingShopId', landingMerchant.id); } catch (e) {}
    // 弹出登录弹窗
    showLoginModal();
  }

  // ===== 初始化 =====
  function init() {
    // 先处理 ?shop= 参数
    var shopResult = handleShopParam();

    // shopResult 可能是 false（无参数）或 Promise
    if (shopResult === false) {
      // 无 shop 参数，走正常登录流程
      if (API.isLoggedIn()) {
        refreshUserFromAPI().then(function (user) {
          if (user) { cachedUser = user; initAfterLogin(); }
          else { showLoginModal(); }
        });
      } else {
        showLoginModal();
      }
    } else {
      // 有 shop 参数，Promise 完成后决定流程
      shopResult.then(function (handled) {
        if (!handled) {
          // 降级到正常首页流程
          if (API.isLoggedIn()) {
            refreshUserFromAPI().then(function (user) {
              if (user) { cachedUser = user; initAfterLogin(); }
              else { showLoginModal(); }
            });
          } else {
            showLoginModal();
          }
        }
      });
    }

    // 绑定钩子页按钮事件
    var longBtn = document.getElementById('landingLongBtn');
    var shortBtn = document.getElementById('landingShortBtn');
    var loginBtn = document.getElementById('landingLoginBtn');
    if (longBtn) longBtn.addEventListener('click', function () { onLandingAction('long'); });
    if (shortBtn) shortBtn.addEventListener('click', function () { onLandingAction('short'); });
    if (loginBtn) loginBtn.addEventListener('click', function () {
      if (!landingMerchant) return;
      try { sessionStorage.setItem('pendingShopId', landingMerchant.id); } catch (e) {}
      showLoginModal();
    });

    var marginEl = document.getElementById('tradeMargin');
    if (marginEl) marginEl.addEventListener('input', updateTradePreview);

    // 搜索框帮助按钮
    var searchInput = document.getElementById('homeSearchInput');
    if (searchInput && searchInput.parentElement) {
      searchInput.parentElement.appendChild(createHelpIcon('home_search'));
    }
    window.addEventListener('resize', function () {
      if (chartInstance && !chartInstance.isDisposed()) chartInstance.resize();
      if (landingChartInstance && !landingChartInstance.isDisposed()) landingChartInstance.resize();
    });

    // 初始隐藏详情页底部
    document.getElementById('detailBottom').style.display = 'none';
  }

  // 暴露给HTML
  window.showAppToast = showAppToast;
  window.hideAppToast = hideAppToast;
  window.toast = toast;
  window.updateTradeStats = function () {};

  init();
})();
