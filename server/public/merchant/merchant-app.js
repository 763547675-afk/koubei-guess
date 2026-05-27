// ========== 口碑竞猜游戏 - 商家端 ==========
const API = '/api';
let token = localStorage.getItem('merchant_token') || '';
let currentPage = 'overview';
let myMerchants = [];
let currentMerchant = null;

// ========== 工具函数 ==========
async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(API + path, { ...options, headers });
  const data = await res.json();
  if (data.code === 401) { showToast('登录已过期', 'error'); doLogout(); throw new Error('登录已过期'); }
  if (data.code !== 0) throw new Error(data.msg || '请求失败');
  return data.data;
}

function showToast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast toast-${type === 'success' ? 'success' : type === 'error' ? 'error' : 'info'}`;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function formatTime(t) { return t ? t.replace('T',' ').substring(0,19) : '-'; }
function formatNum(n, d=2) { return n==null ? '-' : Number(n).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}); }

// ========== 登录 ==========
function renderLogin() {
  document.getElementById('app').innerHTML = `
    <div class="min-h-screen flex items-center justify-center" style="background:linear-gradient(135deg,#0f1219,#1a1f2e)">
      <div class="w-full max-w-sm p-8 rounded-xl" style="background:#171b27; border:1px solid #252a36">
        <div class="text-center mb-8">
          <div class="w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4" style="background:rgba(240,185,11,.1)"><span class="text-3xl">🏪</span></div>
          <h1 class="text-xl font-bold">商家管理中心</h1>
          <p class="text-txt2 text-sm mt-1">口碑竞猜游戏 · 商家端</p>
        </div>
        <!-- 登录表单 -->
        <div id="login-form" class="login-form">
          <div class="space-y-4">
            <div><label class="text-xs text-txt2 block mb-1">手机号</label><input id="login-phone" type="text" placeholder="商家手机号"></div>
            <div><label class="text-xs text-txt2 block mb-1">密码</label><input id="login-pwd" type="password" placeholder="密码"></div>
            <button onclick="doLogin()" class="w-full py-3 rounded-lg font-bold text-sm btn-brand">登 录</button>
          </div>
          <p id="login-err" class="text-down text-xs mt-3 text-center hidden"></p>
          <div style="text-align:center; margin-top:16px;">
            <span style="color:rgba(255,255,255,0.5); font-size:0.85rem;">还没有账号？</span>
            <a href="javascript:showRegisterForm()" style="color:#ffd700; font-size:0.85rem; text-decoration:none; cursor:pointer;">立即注册</a>
          </div>
        </div>
        <!-- 注册表单（默认隐藏） -->
        <div id="register-box" style="display:none;">
          <div class="space-y-4">
            <div><label class="text-xs text-txt2 block mb-1">手机号</label><input id="reg-phone" type="text" maxlength="11" placeholder="手机号"></div>
            <div><label class="text-xs text-txt2 block mb-1">昵称（店铺展示用）</label><input id="reg-nickname" type="text" maxlength="20" placeholder="昵称"></div>
            <div><label class="text-xs text-txt2 block mb-1">密码（6-20位）</label><input id="reg-password" type="password" maxlength="20" placeholder="密码"></div>
            <button onclick="doRegister()" class="w-full py-3 rounded-lg font-bold text-sm btn-brand">注 册</button>
          </div>
          <p id="reg-err" class="text-down text-xs mt-3 text-center hidden"></p>
          <div style="text-align:center; margin-top:12px;">
            <span style="color:rgba(255,255,255,0.5); font-size:0.85rem;">已有账号？</span>
            <a href="javascript:showLoginForm()" style="color:#ffd700; font-size:0.85rem; text-decoration:none; cursor:pointer;">返回登录</a>
          </div>
        </div>
      </div>
    </div>`;
}

// 切换到注册表单
function showRegisterForm() {
  var lf = document.getElementById('login-form');
  if (lf) lf.style.display = 'none';
  document.getElementById('register-box').style.display = 'block';
}

// 返回登录表单
function showLoginForm() {
  document.getElementById('register-box').style.display = 'none';
  var lf = document.getElementById('login-form');
  if (lf) lf.style.display = 'block';
}

// 执行注册
async function doRegister() {
  var phone = document.getElementById('reg-phone').value.trim();
  var nickname = document.getElementById('reg-nickname').value.trim();
  var password = document.getElementById('reg-password').value.trim();
  var errEl = document.getElementById('reg-err');

  if (!phone || phone.length < 11 || !/^\d+$/.test(phone)) {
    errEl.textContent = '请填写正确的手机号';
    errEl.classList.remove('hidden');
    return;
  }
  if (!nickname) {
    errEl.textContent = '请填写昵称';
    errEl.classList.remove('hidden');
    return;
  }
  if (!password || password.length < 6) {
    errEl.textContent = '密码至少6位';
    errEl.classList.remove('hidden');
    return;
  }

  try {
    var resp = await fetch(API + '/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: phone, password: password, nickname: nickname, role: 'merchant' })
    });
    var data = await resp.json();
    if (data.code !== 0) {
      errEl.textContent = data.msg || '注册失败';
      errEl.classList.remove('hidden');
      return;
    }
    // 注册成功，自动登录
    showToast('注册成功，正在进入商家后台...', 'success');
    token = data.data.token;
    localStorage.setItem('merchant_token', token);
    renderMain();
  } catch (e) {
    errEl.textContent = '网络错误，请稍后再试';
    errEl.classList.remove('hidden');
  }
}

async function doLogin() {
  const phone = document.getElementById('login-phone').value;
  const pwd = document.getElementById('login-pwd').value;
  try {
    const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ phone, password: pwd }) });
    if (data.user.role !== 'merchant') throw new Error('该账号不是商家');
    token = data.token;
    localStorage.setItem('merchant_token', token);
    renderMain();
  } catch (e) {
    const err = document.getElementById('login-err');
    err.textContent = e.message;
    err.classList.remove('hidden');
  }
}

function doLogout() { token = ''; localStorage.removeItem('merchant_token'); renderLogin(); }

// ========== 主框架 ==========
async function renderMain() {
  document.getElementById('app').innerHTML = `
    <div class="flex h-screen overflow-hidden">
      <!-- 移动端遮罩 -->
      <div id="sidebar-backdrop" class="sidebar-backdrop" onclick="closeSidebar()"></div>
      <!-- 侧边栏 -->
      <div id="sidebar" class="sidebar w-52 flex-shrink-0 flex flex-col md:relative" style="background:#131720; border-right:1px solid #252a36">
        <div class="p-4 flex items-center gap-2 border-b border-border">
          <span class="text-xl">🏪</span>
          <div><div class="font-bold text-sm">商家管理</div><div class="text-xs text-txt3" id="m-label">加载中...</div></div>
        </div>
        <nav class="flex-1 py-2">
          <div class="sidebar-item" data-page="overview" onclick="switchPage('overview')">📊 数据概览</div>
          <div class="sidebar-item" data-page="info" onclick="switchPage('info')">📝 商家信息</div>
          <div class="sidebar-item" data-page="prizes" onclick="switchPage('prizes')">🎰 奖池管理</div>
          <div class="sidebar-item" data-page="reviews" onclick="switchPage('reviews')">⭐ 评价管理</div>
          <div class="sidebar-item" data-page="coupons" onclick="switchPage('coupons')">🎫 兑换券</div>
          <div class="sidebar-item" data-page="display" onclick="switchPage('display')">📺 大屏投屏</div>
        </nav>
        <div class="p-4 border-t border-border"><button onclick="doLogout()" class="text-txt2 text-xs hover:text-down">退出登录</button></div>
      </div>
      <!-- 内容区 -->
      <div class="flex-1 overflow-auto flex flex-col">
        <!-- 移动端顶栏 -->
        <div class="mobile-header">
          <div class="hamburger" onclick="openSidebar()">☰</div>
          <div class="font-bold text-sm">🏪 商家管理</div>
        </div>
        <div class="flex-1 overflow-auto p-4 md:p-6" id="page-content">加载中...</div>
      </div>
    </div>`;
  try {
    const data = await api('/merchant/mine');
    myMerchants = data.list || [];
    if (myMerchants.length > 0) {
      currentMerchant = myMerchants[0];
      document.getElementById('m-label').textContent = currentMerchant.name;
    } else {
      document.getElementById('m-label').textContent = '未创建商家';
    }
  } catch (e) {
    document.getElementById('m-label').textContent = '加载失败';
  }
  switchPage(currentPage);
}

function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebar-backdrop').classList.add('show');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-backdrop').classList.remove('show');
}

function switchPage(page) {
  currentPage = page;
  closeSidebar();
  document.querySelectorAll('.sidebar-item').forEach(el => el.classList.toggle('active', el.dataset.page === page));
  const renderers = { overview: renderOverview, info: renderInfo, prizes: renderPrizes, reviews: renderReviews, coupons: renderCoupons, display: renderDisplay };
  if (renderers[page]) renderers[page]();
}

// ========== 数据概览 ==========
async function renderOverview() {
  const el = document.getElementById('page-content');
  el.innerHTML = '<div class="text-txt2">加载中...</div>';
  if (!currentMerchant) {
    el.innerHTML = `<div class="fade-in"><h2 class="text-lg font-bold mb-6">📊 数据概览</h2>
      <div class="p-12 rounded-xl text-center" style="background:#171b27; border:1px solid #252a36">
        <div class="text-4xl mb-4">🏪</div><div class="text-txt2 mb-4">您还没有创建商家</div>
        <button class="btn btn-brand" onclick="switchPage('info')">去创建商家</button>
      </div></div>`;
    return;
  }
  try {
    const detail = await api('/merchant/' + currentMerchant.id);
    const m = detail;
    const statusMap = { approved:['✅ 已通过审核','tag-green'], pending:['⏳ 等待审核','tag-yellow'], rejected:['❌ 审核未通过','tag-red'], banned:['🚫 已被封禁','tag-gray'] };
    const [statusText, statusCls] = statusMap[m.status] || ['未知','tag-gray'];
    const changePercent = m.change || ((m.reputation - 100) / 100 * 100);

    el.innerHTML = `
      <div class="fade-in">
        <div class="flex items-center justify-between mb-6">
          <h2 class="text-lg font-bold">📊 数据概览</h2>
          <span class="tag ${statusCls}">${statusText}</span>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6">
          <div class="stat-card p-5 rounded-xl" style="background:#171b27; border:1px solid #252a36">
            <div class="text-txt2 text-xs mb-1">口碑指数</div>
            <div class="text-2xl font-bold text-brand">${formatNum(m.reputation)}</div>
            <div class="text-xs mt-1 ${changePercent>=0?'text-up':'text-down'}">${changePercent>=0?'+':''}${formatNum(changePercent)}%</div>
          </div>
          <div class="stat-card p-5 rounded-xl" style="background:#171b27; border:1px solid #252a36">
            <div class="text-txt2 text-xs mb-1">人气值</div>
            <div class="text-2xl font-bold text-up">${formatNum(m.popularity)}</div>
            <div class="text-xs text-txt3 mt-1">活跃度</div>
          </div>
          <div class="stat-card p-5 rounded-xl" style="background:#171b27; border:1px solid #252a36">
            <div class="text-txt2 text-xs mb-1">总竞猜量</div>
            <div class="text-2xl font-bold text-info">${m.total_volume || 0}</div>
            <div class="text-xs text-txt3 mt-1">笔</div>
          </div>
          <div class="stat-card p-5 rounded-xl" style="background:#171b27; border:1px solid #252a36">
            <div class="text-txt2 text-xs mb-1">奖池等级</div>
            <div class="text-2xl font-bold" style="color:#a78bfa">${(m.prizes||[]).length}</div>
            <div class="text-xs text-txt3 mt-1">个</div>
          </div>
        </div>
        <div class="p-5 rounded-xl mb-6" style="background:#171b27; border:1px solid #252a36">
          <div class="text-sm font-bold mb-3">📈 口碑走势</div>
          <div id="rep-chart" style="height:280px"></div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="p-5 rounded-xl" style="background:#171b27; border:1px solid #252a36">
            <div class="text-sm font-bold mb-3">🎰 奖池概览</div>
            <div class="space-y-2">
              ${(m.prizes||[]).length === 0 ? '<div class="text-txt3 text-sm">暂未配置奖池</div>' :
                (m.prizes||[]).map(p => {
                  const tierMap = { common:['普通','#8c909f'], rare:['稀有','#4d8eff'], epic:['史诗','#a78bfa'], legendary:['传说','#F0B90B'], supreme:['至尊','#F6465D'] };
                  const [tn, tc] = tierMap[p.tier] || [p.tier, '#8c909f'];
                  return `<div class="flex items-center justify-between py-2 border-b border-border">
                    <div><span class="font-bold" style="color:${tc}">${tn}</span> <span class="text-txt2 text-xs">${p.prize_name}</span></div>
                    <div class="text-brand font-mono">${p.chip_cost} 筹码</div>
                  </div>`;
                }).join('')}
            </div>
          </div>
          <div class="p-5 rounded-xl" style="background:#171b27; border:1px solid #252a36">
            <div class="text-sm font-bold mb-3">📋 最新评价</div>
            <div class="space-y-2">
              ${(m.reviews||[]).length === 0 ? '<div class="text-txt3 text-sm">暂无评价</div>' :
                (m.reviews||[]).slice(0,5).map(r => `
                  <div class="py-2 border-b border-border">
                    <div class="flex justify-between"><span class="font-medium text-sm">${r.nickname}</span><span class="text-brand text-xs">${'⭐'.repeat(r.rating||5)}</span></div>
                    <div class="text-txt2 text-xs mt-1 truncate">${r.content||''}</div>
                  </div>
                `).join('')}
            </div>
          </div>
        </div>
      </div>`;

    // 渲染K线图
    setTimeout(() => loadRepChart(currentMerchant.id), 100);
  } catch (e) {
    el.innerHTML = `<div class="text-down">加载失败: ${e.message}</div>`;
  }
}

async function loadRepChart(merchantId) {
  try {
    const data = await api('/kline/' + merchantId + '?limit=60');
    const kline = data.kline || data || [];
    const chart = echarts.init(document.getElementById('rep-chart'));
    const dates = kline.map(k => k.timestamp ? k.timestamp.substring(5,16) : '');
    const closes = kline.map(k => k.close);
    const opens = kline.map(k => k.open);
    chart.setOption({
      backgroundColor: 'transparent',
      grid: { top: 20, right: 20, bottom: 30, left: 50 },
      xAxis: { type: 'category', data: dates, axisLine: { lineStyle: { color: '#252a36' } }, axisLabel: { color: '#8c909f', fontSize: 10, interval: 9 } },
      yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: '#1e222e' } }, axisLabel: { color: '#8c909f', fontSize: 10 } },
      series: [{
        type: 'line', data: closes, smooth: true, symbol: 'none',
        lineStyle: { color: '#F0B90B', width: 2 },
        areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: 'rgba(240,185,11,.2)' }, { offset: 1, color: 'rgba(240,185,11,0)' }] } }
      }],
      tooltip: { trigger: 'axis', backgroundColor: '#171b27', borderColor: '#252a36', textStyle: { color: '#e8eaed', fontSize: 12 } }
    });
  } catch (e) { console.error('K线加载失败', e); }
}

// ========== 商家信息 ==========
async function renderInfo() {
  const el = document.getElementById('page-content');
  if (!currentMerchant) {
    el.innerHTML = `<div class="fade-in"><h2 class="text-lg font-bold mb-6">📝 商家信息</h2>
      <div class="p-6 rounded-xl" style="background:#171b27; border:1px solid #252a36">
        <p class="text-txt2 mb-4">您还没有创建商家，请先创建一个：</p>
        <div class="space-y-4 max-w-lg">
          <div><label class="text-xs text-txt2 block mb-1">商家名称 *</label><input id="new-name" placeholder="如：老王烧烤"></div>
          <div><label class="text-xs text-txt2 block mb-1">分类</label><select id="new-category"><option>美食</option><option>娱乐</option><option>休闲</option><option>购物</option><option>服务</option></select></div>
          <div><label class="text-xs text-txt2 block mb-1">简介</label><textarea id="new-desc" placeholder="简单描述一下您的店铺..."></textarea></div>
          <div><label class="text-xs text-txt2 block mb-1">地址</label><input id="new-addr" placeholder="如：广东·深圳·福田区华强北"></div>
          <div><label class="text-xs text-txt2 block mb-1">电话</label><input id="new-phone" placeholder="联系电话"></div>
          <button class="btn btn-brand" onclick="createMerchant()">创建商家</button>
        </div>
      </div></div>`;
    return;
  }
  try {
    const detail = await api('/merchant/' + currentMerchant.id);
    const m = detail;
    const statusMap = { approved:['✅ 已通过审核','tag-green'], pending:['⏳ 等待审核','tag-yellow'], rejected:['❌ 审核未通过','tag-red'], banned:['🚫 已被封禁','tag-gray'] };
    const [statusText, statusCls] = statusMap[m.status] || ['未知','tag-gray'];

    el.innerHTML = `
      <div class="fade-in">
        <div class="flex items-center justify-between mb-6">
          <h2 class="text-lg font-bold">📝 商家信息</h2>
          <span class="tag ${statusCls}">${statusText}</span>
        </div>
        <div class="p-6 rounded-xl" style="background:#171b27; border:1px solid #252a36">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 md:gap-6 max-w-2xl">
            <div><label class="text-xs text-txt2 block mb-1">商家名称</label><input id="edit-name" value="${m.name||''}"></div>
            <div><label class="text-xs text-txt2 block mb-1">分类</label><select id="edit-category">
              ${['美食','娱乐','休闲','购物','服务'].map(c => `<option ${c===m.category?'selected':''}>${c}</option>`).join('')}
            </select></div>
            <div class="col-span-2"><label class="text-xs text-txt2 block mb-1">简介</label><textarea id="edit-desc">${m.description||''}</textarea></div>
            <div><label class="text-xs text-txt2 block mb-1">地址</label><input id="edit-addr" value="${m.address||''}"></div>
            <div><label class="text-xs text-txt2 block mb-1">电话</label><input id="edit-phone" value="${m.phone||''}"></div>
            <div><label class="text-xs text-txt2 block mb-1">每用户每日兑换上限</label>
              <input id="edit-daily-redeem-limit" type="number" min="0" value="${m.daily_redeem_limit || 0}" placeholder="0=不限制">
              <span class="text-xs text-txt3">限制同一用户每天可兑几次</span></div>
            <div><label class="text-xs text-txt2 block mb-1">每日奖品总上限</label>
              <input id="edit-daily-total-limit" type="number" min="0" value="${m.daily_total_limit || 0}" placeholder="0=不限制">
              <span class="text-xs text-txt3">全店每天最多兑出几份</span></div>
            <div><label class="text-xs text-txt2 block mb-1">口碑指数</label><div class="text-brand font-mono text-lg">${formatNum(m.reputation)}</div></div>
            <div><label class="text-xs text-txt2 block mb-1">入驻时间</label><div class="text-txt2 text-sm">${formatTime(m.created_at)}</div></div>
          </div>
          <div class="mt-6"><button class="btn btn-brand" onclick="saveMerchantInfo()">保存修改</button></div>
        </div>
      </div>`;
  } catch (e) {
    el.innerHTML = `<div class="text-down">加载失败: ${e.message}</div>`;
  }
}

async function createMerchant() {
  const name = document.getElementById('new-name').value;
  if (!name) return showToast('请输入商家名称', 'error');
  try {
    await api('/merchant/create', { method: 'POST', body: JSON.stringify({
      name, category: document.getElementById('new-category').value,
      description: document.getElementById('new-desc').value,
      address: document.getElementById('new-addr').value,
      phone: document.getElementById('new-phone').value
    })});
    showToast('商家创建成功，等待审核', 'success');
    const data = await api('/merchant/mine');
    myMerchants = data.list || [];
    if (myMerchants.length > 0) currentMerchant = myMerchants[0];
    renderInfo();
  } catch (e) { showToast(e.message, 'error'); }
}

async function saveMerchantInfo() {
  if (!currentMerchant) return;
  try {
    await api('/merchant/' + currentMerchant.id, { method: 'PUT', body: JSON.stringify({
      name: document.getElementById('edit-name').value,
      description: document.getElementById('edit-desc').value,
      address: document.getElementById('edit-addr').value,
      phone: document.getElementById('edit-phone').value
    })});
    showToast('保存成功', 'success');
    // 同时保存兑换上限
    try {
      const redeemLimit = Number(document.getElementById('edit-daily-redeem-limit').value) || 0;
      const totalLimit = Number(document.getElementById('edit-daily-total-limit').value) || 0;
      await api('/merchant/' + currentMerchant.id + '/limits', { 
        method: 'PUT', 
        body: JSON.stringify({ daily_redeem_limit: redeemLimit, daily_total_limit: totalLimit }) 
      });
    } catch (e) {
      console.error('保存兑换上限失败', e);
    }
    // 刷新商家数据
    const data = await api('/merchant/mine');
    myMerchants = data.list || [];
    if (myMerchants.length > 0) currentMerchant = myMerchants[0];
  } catch (e) { showToast(e.message, 'error'); }
}

// ========== 奖池管理 ==========
async function renderPrizes() {
  const el = document.getElementById('page-content');
  if (!currentMerchant) { el.innerHTML = '<div class="text-txt2">请先创建商家</div>'; return; }
  el.innerHTML = '<div class="text-txt2">加载中...</div>';
  try {
    const detail = await api('/merchant/' + currentMerchant.id);
    const prizes = detail.prizes || [];
    const tierOrder = ['common','rare','epic','legendary','supreme'];
    const tierMap = { common:['普通 🥉','#8c909f'], rare:['稀有 🥈','#4d8eff'], epic:['史诗 🥇','#a78bfa'], legendary:['传说 💎','#F0B90B'], supreme:['至尊 👑','#F6465D'] };

    // 按 tier 分组
    const groups = {};
    prizes.forEach(p => {
      if (!groups[p.tier]) groups[p.tier] = [];
      groups[p.tier].push(p);
    });
    // 按 tierOrder 排序
    const sortedTiers = Object.keys(groups).sort((a,b) => tierOrder.indexOf(a) - tierOrder.indexOf(b));

    el.innerHTML = `
      <div class="fade-in">
        <div class="flex items-center justify-between mb-6">
          <h2 class="text-lg font-bold">🎰 奖池管理</h2>
          <button class="btn btn-brand" onclick="showAddPrizeModal()">+ 添加奖品</button>
        </div>
        ${sortedTiers.length === 0 ? `
          <div class="p-12 rounded-xl text-center" style="background:#171b27; border:1px solid #252a36">
            <div class="text-4xl mb-4">🎰</div><div class="text-txt2 mb-2">暂未配置奖池</div>
            <div class="text-txt3 text-sm">点击"添加奖品"创建第一个奖池</div>
          </div>
        ` : sortedTiers.map(tier => {
          const items = groups[tier];
          const [tn, tc] = tierMap[tier] || [tier, '#8c909f'];
          const drawMode = items[0].draw_mode || 'probability';
          const isGuaranteed = drawMode === 'guaranteed';
          const chipCost = items[0].chip_cost;
          return `
          <div class="mb-6 rounded-xl overflow-hidden" style="background:#171b27; border:1px solid #252a36">
            <!-- 池子头部 -->
            <div class="p-4 flex items-center justify-between" style="border-top:3px solid ${tc}; border-bottom:1px solid #252a36">
              <div class="flex items-center gap-3">
                <div class="text-base font-bold" style="color:${tc}">${tn}</div>
                <span class="tag ${isGuaranteed ? 'tag-yellow' : 'tag-blue'}">${isGuaranteed ? '🎯 保底模式' : '🎲 概率模式'}</span>
              </div>
              <div class="flex items-center gap-3">
                <div class="text-brand font-bold font-mono">${chipCost} 筹码/次</div>
                <button class="btn btn-brand text-xs" onclick="showAddPrizeModal('${tier}','${drawMode}')">+ 加奖品</button>
              </div>
            </div>
            <!-- 奖品列表 -->
            <div class="divide-y" style="border-color:#1e222e">
              ${items.map(p => {
              const safeName = (p.prize_name||'').replace(/'/g,"&#39;").replace(/"/g,"&quot;");
              const safeDesc = (p.prize_desc||'').replace(/'/g,"&#39;").replace(/"/g,"&quot;");
              return `
              <div class="p-4 flex items-center justify-between">
                <div class="flex items-center gap-3 flex-1 min-w-0">
                  <div class="w-10 h-10 rounded-lg flex items-center justify-center text-lg flex-shrink-0" style="background:rgba(240,185,11,.1)">🎁</div>
                  <div class="min-w-0">
                    <div class="font-medium text-sm truncate">${p.prize_name}</div>
                    <div class="text-xs text-txt3 flex items-center gap-2 mt-0.5">
                      ${p.prize_desc ? `<span>${p.prize_desc}</span>` : ''}
                      ${p.discount_rate ? `<span class="tag tag-green">${(p.discount_rate*10).toFixed(0)}折</span>` : ''}
                      ${!isGuaranteed ? `<span>概率 ${(p.probability*100).toFixed(0)}%</span>` : '<span class="text-up">必中</span>'}
                    </div>
                  </div>
                </div>
                <div class="flex gap-1 flex-shrink-0 ml-2">
                  <button class="btn btn-blue text-xs" data-pid="${p.id}" data-tier="${p.tier}" data-cost="${p.chip_cost}" data-pname="${safeName}" data-pdesc="${safeDesc}" data-rate="${p.discount_rate||''}" data-prob="${p.probability}" data-dm="${p.draw_mode||'probability'}" onclick="editPrizeFromAttrs(this)">编辑</button>
                  <button class="btn btn-red text-xs" data-pid="${p.id}" onclick="deletePrize(this.dataset.pid)">删除</button>
                </div>
              </div>
              `;
            }).join('')}
            </div>
            <!-- 池子底部统计 -->
            <div class="p-3 text-xs text-txt3" style="background:#131720; border-top:1px solid #252a36">
              📦 共 ${items.length} 个奖品 · ${isGuaranteed ? '保底模式：随机抽一个，必中奖' : '概率模式：按概率判定是否中奖'}
            </div>
          </div>`;
        }).join('')}
        <div class="p-4 rounded-xl text-xs text-txt3" style="background:#171b27; border:1px solid #252a36">
          💡 提示：每个等级池可以添加多个奖品（如：香肠、鸡腿、可乐等），玩家抽奖时从该池子的所有奖品中抽取。同一等级池的抽奖模式必须一致。
        </div>
      </div>`;
  } catch (e) { el.innerHTML = `<div class="text-down">加载失败: ${e.message}</div>`; }
}

function showAddPrizeModal(preSelectTier, preDrawMode) {
  const isAddingToPool = !!preSelectTier; // 是往已有池子加奖品
  const tierMap = { common:'普通 🥉', rare:'稀有 🥈', epic:'史诗 🥇', legendary:'传说 💎', supreme:'至尊 👑' };
  const poolLabel = isAddingToPool ? tierMap[preSelectTier] || preSelectTier : '';
  const isGuaranteed = preDrawMode === 'guaranteed';

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };

  if (isAddingToPool) {
    // 精简模式：往已有池子加奖品，只填奖品信息
    overlay.innerHTML = `
      <div class="w-full max-w-md rounded-xl p-6" style="background:#171b27; border:1px solid #252a36">
        <h3 class="font-bold text-lg mb-2">添加奖品到「${poolLabel}」</h3>
        <p class="text-xs text-txt3 mb-4">新奖品将加入该等级池，与其他奖品一起供玩家抽取</p>
        <div class="space-y-3">
          <div><label class="text-xs text-txt2 block mb-1">奖品名称 *</label><input id="p-name" placeholder="如：香肠、鸡腿、可乐"></div>
          <div><label class="text-xs text-txt2 block mb-1">奖品描述</label><input id="p-desc" placeholder="如：秘制烤肠一根、招牌鸡腿一份"></div>
          <div><label class="text-xs text-txt2 block mb-1">折扣率(0.8=8折，无折扣留空)</label><input id="p-rate" type="number" step="0.1" placeholder="0.8"></div>
          ${!isGuaranteed ? `<div><label class="text-xs text-txt2 block mb-1">中奖概率</label><input id="p-prob" type="number" step="0.01" placeholder="0.1"></div>` : ''}
        </div>
        <div class="flex gap-2 mt-5">
          <button class="btn btn-brand flex-1" onclick="addPrize('${preSelectTier}')">确认添加</button>
          <button class="btn btn-gray flex-1" onclick="this.closest('.modal-overlay').remove()">取消</button>
        </div>
      </div>`;
  } else {
    // 完整模式：创建新池子
    overlay.innerHTML = `
      <div class="w-full max-w-md rounded-xl p-6" style="background:#171b27; border:1px solid #252a36">
        <h3 class="font-bold text-lg mb-4">创建新奖池</h3>
        <div class="space-y-3">
          <div><label class="text-xs text-txt2 block mb-1">奖池等级</label>
            <select id="p-tier" onchange="onTierChange()">
              <option value="common">普通 🥉</option><option value="rare">稀有 🥈</option><option value="epic">史诗 🥇</option><option value="legendary">传说 💎</option><option value="supreme">至尊 👑</option>
            </select>
            <div id="p-tier-hint" class="text-xs text-txt3 mt-1"></div></div>
          <div><label class="text-xs text-txt2 block mb-1">抽奖模式</label>
            <select id="p-draw-mode" onchange="toggleProbField()">
              <option value="probability">🎲 概率模式 — 按概率判定，可能空奖</option>
              <option value="guaranteed">🎯 保底模式 — 必中奖，多奖品随机取一</option>
            </select></div>
          <div><label class="text-xs text-txt2 block mb-1">筹码消耗</label><input id="p-cost" type="number" placeholder="100"></div>
          <div><label class="text-xs text-txt2 block mb-1">奖品名称 *</label><input id="p-name" placeholder="如：香肠、鸡腿、8折优惠券"></div>
          <div><label class="text-xs text-txt2 block mb-1">奖品描述</label><input id="p-desc" placeholder="如：秘制烤肠一根、招牌鸡腿一份"></div>
          <div><label class="text-xs text-txt2 block mb-1">折扣率(0.8=8折，无折扣留空)</label><input id="p-rate" type="number" step="0.1" placeholder="0.8"></div>
          <div id="p-prob-wrap"><label class="text-xs text-txt2 block mb-1">中奖概率</label><input id="p-prob" type="number" step="0.01" placeholder="0.1"></div>
        </div>
        <div class="flex gap-2 mt-5">
          <button class="btn btn-brand flex-1" onclick="addPrize()">确认创建</button>
          <button class="btn btn-gray flex-1" onclick="this.closest('.modal-overlay').remove()">取消</button>
        </div>
      </div>`;
  }
  document.body.appendChild(overlay);

  // 完整模式下检测已有tier
  if (!isAddingToPool) onTierChange();
}

// 当选择已有tier时，自动锁定draw_mode和chip_cost
async function onTierChange() {
  const tier = document.getElementById('p-tier');
  const hintEl = document.getElementById('p-tier-hint');
  const modeEl = document.getElementById('p-draw-mode');
  const costEl = document.getElementById('p-cost');
  if (!tier || !hintEl || !currentMerchant) return;

  try {
    const detail = await api('/merchant/' + currentMerchant.id);
    const existing = (detail.prizes || []).filter(p => p.tier === tier.value);
    if (existing.length > 0) {
      const dm = existing[0].draw_mode || 'probability';
      const cc = existing[0].chip_cost;
      modeEl.value = dm;
      modeEl.disabled = true;
      costEl.value = cc;
      costEl.disabled = true;
      toggleProbField();
      hintEl.innerHTML = `<span class="text-up">✅ 该等级已有 ${existing.length} 个奖品，新奖品将加入此池</span>`;
    } else {
      modeEl.disabled = false;
      costEl.disabled = false;
      hintEl.innerHTML = '新建奖池等级';
    }
  } catch (e) {}
}

function toggleProbField() {
  const mode = document.getElementById('p-draw-mode');
  const wrap = document.getElementById('p-prob-wrap');
  if (!mode || !wrap) return;
  wrap.style.display = mode.value === 'guaranteed' ? 'none' : '';
}

async function addPrize(fixedTier) {
  if (!currentMerchant) return;
  try {
    let tier, drawMode, chipCost;

    if (fixedTier) {
      // 从池子内加奖品：自动获取该池的draw_mode和chip_cost
      const detail = await api('/merchant/' + currentMerchant.id);
      const existing = (detail.prizes || []).filter(p => p.tier === fixedTier);
      if (existing.length === 0) { showToast('奖池不存在', 'error'); return; }
      tier = fixedTier;
      drawMode = existing[0].draw_mode || 'probability';
      chipCost = existing[0].chip_cost;
    } else {
      // 从顶部按钮创建新池子
      tier = document.getElementById('p-tier').value;
      drawMode = document.getElementById('p-draw-mode').value;
      chipCost = Number(document.getElementById('p-cost').value);
    }

    await api('/merchant/' + currentMerchant.id + '/prizes', { method: 'POST', body: JSON.stringify({
      tier,
      chip_cost: chipCost,
      prize_name: document.getElementById('p-name').value,
      prize_desc: document.getElementById('p-desc').value || '',
      discount_rate: Number(document.getElementById('p-rate').value) || null,
      probability: drawMode === 'guaranteed' ? 1 : (Number(document.getElementById('p-prob').value) || 0.5),
      draw_mode: drawMode
    })});
    showToast('添加成功', 'success');
    document.querySelector('.modal-overlay').remove();
    renderPrizes();
  } catch (e) { showToast(e.message, 'error'); }
}

function editPrizeFromAttrs(btn) {
  const d = btn.dataset;
  editPrize(d.pid, d.tier, Number(d.cost), d.pname, d.pdesc, d.rate ? Number(d.rate) : null, Number(d.prob), d.dm);
}

function editPrize(id, tier, cost, name, desc, rate, prob, drawMode) {
  const dm = drawMode || 'probability';
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="w-full max-w-md rounded-xl p-6" style="background:#171b27; border:1px solid #252a36">
      <h3 class="font-bold text-lg mb-4">编辑奖品</h3>
      <div class="space-y-3">
        <div><label class="text-xs text-txt2 block mb-1">抽奖模式</label>
          <select id="ep-draw-mode" onchange="toggleEditProbField()">
            <option value="probability" ${dm==='probability'?'selected':''}>🎲 概率模式</option>
            <option value="guaranteed" ${dm==='guaranteed'?'selected':''}>🎯 保底模式</option>
          </select></div>
        <div><label class="text-xs text-txt2 block mb-1">筹码消耗</label><input id="ep-cost" type="number" value="${cost}"></div>
        <div><label class="text-xs text-txt2 block mb-1">奖品名称</label><input id="ep-name" value="${name}"></div>
        <div><label class="text-xs text-txt2 block mb-1">奖品描述</label><input id="ep-desc" value="${desc||''}"></div>
        <div><label class="text-xs text-txt2 block mb-1">折扣率</label><input id="ep-rate" type="number" step="0.1" value="${rate||''}"></div>
        <div id="ep-prob-wrap" ${dm==='guaranteed'?'style="display:none"':''}><label class="text-xs text-txt2 block mb-1">中奖概率</label><input id="ep-prob" type="number" step="0.01" value="${prob}"></div>
      </div>
      <div class="flex gap-2 mt-5">
        <button class="btn btn-brand flex-1" onclick="updatePrize('${id}')">保存</button>
        <button class="btn btn-gray flex-1" onclick="this.closest('.modal-overlay').remove()">取消</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
}

function toggleEditProbField() {
  const mode = document.getElementById('ep-draw-mode');
  const wrap = document.getElementById('ep-prob-wrap');
  if (!mode || !wrap) return;
  wrap.style.display = mode.value === 'guaranteed' ? 'none' : '';
}

async function updatePrize(prizeId) {
  if (!currentMerchant) return;
  try {
    const drawMode = document.getElementById('ep-draw-mode').value;
    await api('/merchant/' + currentMerchant.id + '/prizes/' + prizeId, { method: 'PUT', body: JSON.stringify({
      chip_cost: Number(document.getElementById('ep-cost').value),
      prize_name: document.getElementById('ep-name').value,
      prize_desc: document.getElementById('ep-desc').value || '',
      discount_rate: Number(document.getElementById('ep-rate').value) || null,
      probability: drawMode === 'guaranteed' ? 1 : Number(document.getElementById('ep-prob').value),
      draw_mode: drawMode
    })});
    showToast('更新成功', 'success');
    document.querySelector('.modal-overlay').remove();
    renderPrizes();
  } catch (e) { showToast(e.message, 'error'); }
}

async function deletePrize(prizeId) {
  if (!confirm('确认删除此奖品？')) return;
  if (!currentMerchant) return;
  try {
    await api('/merchant/' + currentMerchant.id + '/prizes/' + prizeId, { method: 'DELETE' });
    showToast('已删除', 'success');
    renderPrizes();
  } catch (e) { showToast(e.message, 'error'); }
}

// ========== 评价管理 ==========
async function renderReviews() {
  const el = document.getElementById('page-content');
  if (!currentMerchant) { el.innerHTML = '<div class="text-txt2">请先创建商家</div>'; return; }
  el.innerHTML = '<div class="text-txt2">加载中...</div>';
  try {
    const detail = await api('/merchant/' + currentMerchant.id);
    const reviews = detail.reviews || [];
    el.innerHTML = `
      <div class="fade-in">
        <h2 class="text-lg font-bold mb-6">⭐ 评价管理</h2>
        ${reviews.length === 0 ? `
          <div class="p-12 rounded-xl text-center" style="background:#171b27; border:1px solid #252a36">
            <div class="text-4xl mb-4">⭐</div><div class="text-txt2">暂无评价</div>
            <div class="text-txt3 text-sm mt-1">玩家参与竞猜后可以发表评价</div>
          </div>
        ` : `
          <div class="rounded-xl overflow-x-auto" style="background:#171b27; border:1px solid #252a36">
            <table>
              <thead><tr><th>用户</th><th>评分</th><th>评价内容</th><th>点赞</th><th>时间</th></tr></thead>
              <tbody>
                ${reviews.map(r => `
                  <tr>
                    <td class="font-medium">${r.nickname||r.user_id}</td>
                    <td><span class="text-brand">${'⭐'.repeat(r.rating||5)}</span></td>
                    <td class="text-txt2 max-w-xs truncate">${r.content||'-'}</td>
                    <td class="text-up">👍 ${r.likes||0}</td>
                    <td class="text-txt2 text-xs">${formatTime(r.created_at)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </div>`;
  } catch (e) { el.innerHTML = `<div class="text-down">加载失败: ${e.message}</div>`; }
}

// ========== 兑换券 ==========
async function renderCoupons() {
  const el = document.getElementById('page-content');
  if (!currentMerchant) { el.innerHTML = '<div class="text-txt2">请先创建商家</div>'; return; }
  el.innerHTML = '<div class="text-txt2">加载中...</div>';
  try {
    const data = await api('/merchant/' + currentMerchant.id + '/coupons');
    const coupons = data.list || [];
    el.innerHTML = `
      <div class="fade-in">
        <h2 class="text-lg font-bold mb-6">🎫 兑换券</h2>
        <!-- 核销区 -->
        <div class="p-5 rounded-xl mb-6" style="background:#171b27; border:1px solid #252a36">
          <div class="text-sm font-bold mb-3">🔍 输入6位核销码核销</div>
          <div class="flex gap-3 flex-wrap sm:flex-nowrap">
            <input id="redeem-code" placeholder="输入玩家出示的6位核销码" class="flex-1 min-w-0" maxlength="6" style="font-size:20px;letter-spacing:6px;text-align:center;font-weight:700">
            <button class="btn btn-brand" onclick="redeemCoupon()">核 销</button>
          </div>
          <div class="text-xs text-txt3 mt-2">💡 玩家点击「使用」后会生成6位核销码，输入即可核销</div>
          <div id="redeem-result" class="mt-3 hidden"></div>
        </div>
        <!-- 券列表 -->
        <div class="rounded-xl overflow-x-auto" style="background:#171b27; border:1px solid #252a36">
          <div class="p-4 border-b border-border flex items-center justify-between">
            <div class="text-sm font-bold">兑换券列表</div>
            <div class="flex gap-2">
              <select id="coupon-filter" onchange="filterCoupons()" class="text-sm py-1 px-3 rounded-lg" style="background:#0f1219; border:1px solid #252a36; color:#e8eaed">
                <option value="">全部</option>
                <option value="unused">未使用</option>
                <option value="pending_verify">待核销</option>
                <option value="used">已使用</option>
                <option value="expired">已过期</option>
              </select>
            </div>
          </div>
          <table>
            <thead><tr><th>兑换码/核销码</th><th>用户</th><th>权益</th><th>状态</th><th>创建时间</th><th>使用时间</th></tr></thead>
            <tbody id="coupon-tbody">
              ${coupons.length === 0 ? '<tr><td colspan="6" class="text-center text-txt3 py-8">暂无兑换券</td></tr>' :
                coupons.map(c => {
                  const statusMap = { unused:['未使用','tag-green'], pending_verify:['待核销','tag-yellow'], used:['已使用','tag-gray'], expired:['已过期','tag-red'] };
                  const [sl, sc] = statusMap[c.status] || [c.status,'tag-gray'];
                  const codeDisplay = c.redeem_code ? `<span style="color:#F0B90B;font-weight:700;font-size:14px;letter-spacing:3px">${c.redeem_code}</span>` : `<span class="font-mono text-xs">${c.code}</span>`;
                  return `<tr data-status="${c.status}">
                    <td>${codeDisplay}</td>
                    <td>${c.user_name||c.user_id}</td>
                    <td>${c.prize_name}</td>
                    <td><span class="tag ${sc}">${sl}</span></td>
                    <td class="text-txt2 text-xs">${formatTime(c.created_at)}</td>
                    <td class="text-txt2 text-xs">${formatTime(c.used_at)}</td>
                  </tr>`;
                }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  } catch (e) { el.innerHTML = `<div class="text-down">加载失败: ${e.message}</div>`; }
}

async function redeemCoupon() {
  if (!currentMerchant) return;
  const redeemCode = document.getElementById('redeem-code').value.trim();
  if (!redeemCode) return showToast('请输入核销码', 'error');
  if (redeemCode.length !== 6 || !/^\d{6}$/.test(redeemCode)) return showToast('核销码为6位数字', 'error');

  // === P0-4 防抖：禁用按钮，防止重复提交 ===
  const btn = document.querySelector('button[onclick="redeemCoupon()"]');
  if (!btn) return;
  btn.disabled = true;
  btn.textContent = '核销中...';
  // === 防抖结束 ===

  try {
    const data = await api('/merchant/' + currentMerchant.id + '/redeem', { method: 'POST', body: JSON.stringify({ redeem_code: redeemCode })});
    showToast('核销成功！', 'success');
    const result = document.getElementById('redeem-result');
    result.classList.remove('hidden');
    result.innerHTML = `<div class="p-3 rounded-lg" style="background:rgba(2,192,118,.1); border:1px solid rgba(2,192,118,.3)">
      <div class="text-up font-bold">✅ 核销成功</div>
      <div class="text-sm text-txt2 mt-1">权益：${data.prize_name} | 用户：${data.user_name}</div>
    </div>`;
    document.getElementById('redeem-code').value = '';
    setTimeout(() => renderCoupons(), 1000);
  } catch (e) {
    const result = document.getElementById('redeem-result');
    result.classList.remove('hidden');
    result.innerHTML = `<div class="p-3 rounded-lg" style="background:rgba(246,70,93,.1); border:1px solid rgba(246,70,93,.3)">
      <div class="text-down font-bold">❌ 核销失败</div>
      <div class="text-sm text-txt2 mt-1">${e.message}</div>
    </div>`;
  } finally {
    // === P0-4 恢复按钮 ===
    btn.disabled = false;
    btn.textContent = '核 销';
  }
}

function filterCoupons() {
  const status = document.getElementById('coupon-filter').value;
  document.querySelectorAll('#coupon-tbody tr').forEach(row => {
    if (!status || row.dataset.status === status) row.style.display = '';
    else row.style.display = 'none';
  });
}

// ========== 大屏投屏面板 ==========
async function renderDisplay() {
  const el = document.getElementById('page-content');
  if (!currentMerchant) {
    el.innerHTML = '<div class="text-txt2">请先创建商家</div>';
    return;
  }
  const displayUrl = location.origin + '/tv';
  el.innerHTML = `
    <div class="fade-in">
      <h2 class="text-lg font-bold mb-6">📺 大屏投屏</h2>
      <div class="p-6 rounded-xl mb-6" style="background:#171b27; border:1px solid #252a36">
        <div class="text-sm font-bold mb-4">🔑 投屏码（1小时有效）</div>
        <div class="flex items-center gap-4 mb-4">
          <div id="display-code-box" class="text-3xl font-bold text-brand tracking-widest" style="font-family:monospace">------</div>
          <button class="btn btn-brand" onclick="generateDisplayCode()">生成/刷新</button>
        </div>
        <div class="text-xs text-txt3 mb-4">💡 在大屏设备上打开以下网址，输入投屏码即可连接</div>
        <div class="flex items-center gap-2 mb-3">
          <span class="text-txt2 text-sm">投屏网址：</span>
          <code class="text-brand text-sm">${displayUrl}</code>
          <button class="btn btn-blue text-xs" onclick="copyDisplayUrl('${displayUrl}')">复制</button>
        </div>
        <div class="text-xs text-txt3">
          📌 使用方法：<br>
          1. 在电视/大屏设备浏览器打开 ${displayUrl}<br>
          2. 输入上方6位投屏码<br>
          3. 自动显示本店的实时热度大屏<br>
          4. 首次打开后添加书签，后续一键直达
        </div>
      </div>
      <div class="p-4 rounded-xl text-xs text-txt3" style="background:#171b27; border:1px solid #252a36">
        ⚠️ 注意：投屏码存储在服务器内存中，服务重启后需要重新生成。
      </div>
    </div>`;
}

async function generateDisplayCode() {
  if (!currentMerchant) return;
  try {
    const data = await api('/display-code', { method: 'POST' });
    document.getElementById('display-code-box').textContent = data.display_code;
    showToast('投屏码已生成，有效期1小时', 'success');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

function copyDisplayUrl(url) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(url).then(() => showToast('已复制', 'success'));
  } else {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('已复制', 'success');
  }
}

// ========== 启动 ==========
if (token) {
  api('/auth/me').then(data => {
    if (data.role === 'merchant') renderMain();
    else { showToast('请使用商家账号登录', 'error'); renderLogin(); }
  }).catch(() => renderLogin());
} else {
  renderLogin();
}
