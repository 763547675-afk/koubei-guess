/**
 * 口碑竞猜游戏 - 玩家端 API 通信层
 * 封装所有后端接口调用，统一 token 管理、错误处理、数据转换
 */
var API = (function () {
  // ===== 配置 =====
  var BASE = '';  // 同源部署，留空即可；跨域时填如 http://localhost:8080
  var TOKEN_KEY = 'koubei_token';
  var USER_KEY = 'koubei_user';

  // ===== Token 管理 =====
  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }
  function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
  }
  function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
  function saveUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
  function getLocalUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch (e) { return null; }
  }
  function isLoggedIn() {
    return !!getToken();
  }

  // ===== 通用请求 =====
  function request(method, url, body, noAuth) {
    var opts = {
      method: method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (!noAuth && getToken()) {
      opts.headers['Authorization'] = 'Bearer ' + getToken();
    }
    if (body && method !== 'GET') {
      opts.body = JSON.stringify(body);
    }
    return fetch(BASE + url, opts)
      .then(function (res) { return res.json(); })
      .then(function (json) {
        // 401 → 自动登出
        if (json.code === 401) {
          clearToken();
          if (typeof _onAuthExpired === 'function') _onAuthExpired();
        }
        return json;
      })
      .catch(function (err) {
        console.error('[API Error]', method, url, err);
        return { code: -1, msg: '网络错误，请检查连接' };
      });
  }

  // ===== 认证模块 =====
  function login(phone, password, inviteCode) {
    return request('POST', '/api/auth/login', { phone: phone, password: password, invite_code: inviteCode }, true)
      .then(function (res) {
        if (res.code === 0) {
          setToken(res.data.token);
          saveUser(res.data.user);
        }
        return res;
      });
  }

  function register(phone, password, nickname, role, inviteCode) {
    return request('POST', '/api/auth/register', {
      phone: phone, password: password, nickname: nickname, role: role || 'player', invite_code: inviteCode
    }, true).then(function (res) {
      if (res.code === 0) {
        setToken(res.data.token);
        saveUser(res.data.user);
      }
      return res;
    });
  }

  function getMe() {
    return request('GET', '/api/auth/me');
  }

  // ===== 商家模块 =====
  function getMerchantList(params) {
    var qs = '';
    if (params) {
      var parts = [];
      if (params.category) parts.push('category=' + encodeURIComponent(params.category));
      if (params.keyword) parts.push('keyword=' + encodeURIComponent(params.keyword));
      if (params.page) parts.push('page=' + params.page);
      if (params.pageSize) parts.push('pageSize=' + params.pageSize);
      if (parts.length) qs = '?' + parts.join('&');
    }
    return request('GET', '/api/merchant/list' + qs);
  }

  function getMerchantDetail(id) {
    return request('GET', '/api/merchant/' + id);
  }

  function getMerchantPrizes(id) {
    return request('GET', '/api/merchant/' + id + '/prizes');
  }

  function createMerchant(name, category, description) {
    return request('POST', '/api/merchant/create', { name: name, category: category || '餐饮美食', description: description || '' });
  }
  function openPosition(merchantId, direction, leverage, margin) {
    return request('POST', '/api/trade/open', {
      merchant_id: merchantId,
      direction: direction,
      leverage: leverage,
      margin: margin
    });
  }

  function closePosition(positionId) {
    return request('POST', '/api/trade/close/' + positionId);
  }

  function getPositions() {
    return request('GET', '/api/trade/positions');
  }

  function getHistory(params) {
    var qs = '';
    if (params) {
      var parts = [];
      if (params.page) parts.push('page=' + params.page);
      if (params.pageSize) parts.push('pageSize=' + params.pageSize);
      if (parts.length) qs = '?' + parts.join('&');
    }
    return request('GET', '/api/trade/history' + qs);
  }

  // ===== K线模块 =====
  function getKline(merchantId, period, limit) {
    var qs = '?period=' + (period || '1min') + '&limit=' + (limit || 100);
    return request('GET', '/api/kline/' + merchantId + qs);
  }

  function getRealtimePrice(merchantId) {
    return request('GET', '/api/kline/' + merchantId + '/price');
  }

  // ===== 奖励模块 =====
  function checkin() {
    return request('POST', '/api/reward/checkin');
  }

  function getTasks() {
    return request('GET', '/api/reward/tasks');
  }

  function claimTask(taskKey) {
    return request('POST', '/api/reward/tasks/' + taskKey + '/claim');
  }

  function drawPrize(merchantId, tier) {
    return request('POST', '/api/reward/draw', { merchant_id: merchantId, tier: tier });
  }

  function getCoupons() {
    return request('GET', '/api/reward/coupons');
  }

  function redeemCoupon(couponId) {
    console.log('[API] redeemCoupon called, couponId:', couponId);
    return request('POST', '/api/reward/redeem', { coupon_id: couponId });
  }

  function getRanking(type, limit) {
    var qs = '?type=' + (type || 'chips') + '&limit=' + (limit || 50);
    return request('GET', '/api/reward/ranking' + qs);
  }

  // ===== WebSocket 实时价格（P0-1 指数退避重连） =====
  var ws = null;
  var wsCallbacks = {};
  var wsReconnectTimer = null;
  var wsReconnectAttempts = 0;
  var WS_MAX_RECONNECT_DELAY = 30000;   // 最大30秒
  var WS_BASE_RECONNECT_DELAY = 1000;   // 初始1秒
  var wsManualClose = false;            // 手动关闭标志

  function connectWS() {
    // 若已连接或正在连接，不重复创建
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    var protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var wsUrl = protocol + '//' + location.host + '/ws';
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      console.warn('[WS] 创建失败', e);
      return;
    }

    ws.onopen = function () {
      console.log('[WS] 连接成功');
      wsReconnectAttempts = 0; // 重置重试计数

      // 认证
      if (getToken()) {
        ws.send(JSON.stringify({ type: 'auth', token: getToken() }));
      }
      // 重新订阅之前关注的商家（重连后自动恢复）
      var mids = Object.keys(wsCallbacks);
      mids.forEach(function (mid) {
        wsSend({ type: 'subscribe', merchant_id: mid });
      });
    };

    ws.onmessage = function (evt) {
      try {
        var msg = JSON.parse(evt.data);
        if (msg.type === 'price_update' && msg.data) {
          Object.keys(msg.data).forEach(function (mid) {
            var cbs = wsCallbacks[mid];
            if (cbs && cbs.length) {
              cbs.forEach(function (cb) {
                try { cb(mid, msg.data[mid]); } catch (e) {}
              });
            }
          });
        }
      } catch (e) {}
    };

    ws.onclose = function (event) {
      console.log('[WS] 连接关闭 (code: ' + event.code + ')');
      ws = null;
      if (!wsManualClose) {
        // 指数退避重连
        var delay = Math.min(WS_BASE_RECONNECT_DELAY * Math.pow(2, wsReconnectAttempts), WS_MAX_RECONNECT_DELAY);
        wsReconnectAttempts++;
        console.log('[WS] ' + (delay / 1000) + 's 后尝试重连 (第' + wsReconnectAttempts + '次)');
        wsReconnectTimer = setTimeout(connectWS, delay);
      }
    };

    ws.onerror = function () {
      // onclose 随后触发，重连逻辑在那里处理
    };
  }

  function wsSend(msg) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  function subscribeMerchant(merchantId, callback) {
    if (!wsCallbacks[merchantId]) wsCallbacks[merchantId] = [];
    wsCallbacks[merchantId].push(callback);
    wsSend({ type: 'subscribe', merchant_id: merchantId });
    connectWS();
  }

  function unsubscribeMerchant(merchantId) {
    delete wsCallbacks[merchantId];
    wsSend({ type: 'unsubscribe', merchant_id: merchantId });
  }

  function disconnectWS() {
    wsManualClose = true;               // 阻止重连
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (ws) {
      ws.close();
      ws = null;
    }
    wsReconnectAttempts = 0;            // 重置重试计数
    wsCallbacks = {};
  }

  // ===== 认证过期回调 =====
  var _onAuthExpired = null;
  function onAuthExpired(fn) { _onAuthExpired = fn; }

  // ===== 评价接口（后端暂无独立评价路由，使用reviews表） =====
  // TODO: 后端需要新增评价路由，暂时前端保留本地评价逻辑的降级

  // ===== 评价接口 =====
  function submitReview(merchantId, rating, content) {
    return request('POST', '/api/merchant/' + merchantId + '/reviews', { rating: rating, content: content });
  }

  function getReviews(merchantId, params) {
    var qs = '';
    if (params) {
      var parts = [];
      if (params.page) parts.push('page=' + params.page);
      if (params.pageSize) parts.push('pageSize=' + params.pageSize);
      if (parts.length) qs = '?' + parts.join('&');
    }
    return request('GET', '/api/merchant/' + merchantId + '/reviews' + qs);
  }

  // ===== 对外暴露 =====
  return {
    // Token / 用户
    getToken: getToken, setToken: setToken, clearToken: clearToken,
    isLoggedIn: isLoggedIn, getLocalUser: getLocalUser, saveUser: saveUser,
    // 认证
    login: login, register: register, getMe: getMe,
    // 商家
    getMerchantList: getMerchantList, getMerchantDetail: getMerchantDetail, getMerchantPrizes: getMerchantPrizes, createMerchant: createMerchant,
    // 评价
    submitReview: submitReview, getReviews: getReviews,
    // 竞猜
    openPosition: openPosition, closePosition: closePosition,
    getPositions: getPositions, getHistory: getHistory,
    // K线
    getKline: getKline, getRealtimePrice: getRealtimePrice,
    // 奖励
    checkin: checkin, getTasks: getTasks, claimTask: claimTask,
    drawPrize: drawPrize, getCoupons: getCoupons, redeemCoupon: redeemCoupon, getRanking: getRanking,
    // WebSocket
    connectWS: connectWS, disconnectWS: disconnectWS,
    subscribeMerchant: subscribeMerchant, unsubscribeMerchant: unsubscribeMerchant,
    // 事件
    onAuthExpired: onAuthExpired
  };
})();
