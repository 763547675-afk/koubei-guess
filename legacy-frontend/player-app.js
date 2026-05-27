// player-app.js - 玩家端核心逻辑（V3 - 简洁版：左交易+右盘口）
(function(){
    var selectedMerchantId=null,klineDataCache={},chartInstance=null,mobileChartInstance=null;
    var currentLeverage=1,currentMarginMode='cross',currentMobileTab='home';
    var currentPeriod='intraday';
    var selectedEvalType=null;
    var miniChartInstance=null;
    // 盘口数据
    var orderBook={asks:[],bids:[]};
    var orderBookTimer=null;

    // ===== 辅助 =====
    function levelBadgeHTML(level){
        return '<span class="level-badge level-'+level+'">Lv.'+level+'</span>';
    }
    function expPercent(exp){
        var lvl=KL.calcUserLevel(exp||0);
        var cur=KL.USER_LEVEL_EXP[lvl]||0;
        var next=KL.USER_LEVEL_EXP[lvl+1]||cur+1000;
        if(lvl>=4)return 100;
        return Math.min(100,((exp-cur)/(next-cur))*100);
    }

    // ===== 核心刷新 =====
    function refreshUserInfo(){
        KL.resetDailyAd();KL.checkDailyReset();
        var u=KL.getCurUser();if(!u)return;var sys=KL.getSystem();
        // 冷启动横幅显示
        var coldBanner=document.getElementById('coldStartBanner');
        if(coldBanner){
            var coldInfo=KL.getColdStartInfo();
            coldBanner.style.display=coldInfo.isCold?'block':'none';
        }
        var el;
        el=document.getElementById('navUserName');if(el)el.textContent=u.nickname;
        el=document.getElementById('navChips');if(el)el.textContent=u.chips.toFixed(2);
        el=document.getElementById('navUserLevel');if(el){el.className='level-badge level-'+u.level;el.textContent='Lv.'+u.level;}
        el=document.getElementById('assetName');if(el)el.textContent=u.nickname;
        el=document.getElementById('assetLevel');if(el){el.className='level-badge level-'+u.level;el.innerHTML='Lv.'+u.level;}
        el=document.getElementById('assetExp');if(el)el.textContent=(u.exp||0)+' / '+(KL.USER_LEVEL_EXP[u.level+1]||'∞');
        el=document.getElementById('assetExpBar');if(el)el.style.width=expPercent(u.exp||0)+'%';
        el=document.getElementById('assetChips');if(el)el.textContent=u.chips.toFixed(2);
        el=document.getElementById('assetAdCount');if(el)el.textContent=u.dailyAdCount+'/'+sys.maxAdPerDay;
        el=document.getElementById('watchAdBtn');if(el)el.textContent='看广告领'+sys.adReward+'筹码';
        el=document.getElementById('assetNickname');if(el)el.textContent=u.nickname||'未设置昵称';
        var sig=u.signature||'点击进入个人中心 →';
        el=document.getElementById('assetSignature');if(el)el.textContent=sig;
        renderNavAvatar(u.avatar);
        var nickEl=document.getElementById('editNickname');if(nickEl)nickEl.value=u.nickname||'';
        var sigEl=document.getElementById('editSignature');if(sigEl)sigEl.value=u.signature||'';
        el=document.getElementById('mEditNickname');if(el)el.value=u.nickname||'';
        el=document.getElementById('mEditSignature');if(el)el.value=u.signature||'';
        el=document.getElementById('pChips');if(el)el.textContent=u.chips.toFixed(2);
        el=document.getElementById('pLevel');if(el)el.textContent='Lv.'+u.level;
        el=document.getElementById('pLevelBadge');if(el){el.className='level-badge level-'+u.level;el.textContent='Lv.'+u.level;}
        el=document.getElementById('pExpValue');if(el)el.textContent=u.exp||0;
        el=document.getElementById('pExpBar');if(el)el.style.width=expPercent(u.exp||0)+'%';
        el=document.getElementById('pAdCount');if(el)el.textContent=u.dailyAdCount+'/'+sys.maxAdPerDay;
        el=document.getElementById('pInviteCode');if(el)el.textContent=u.inviteCode||'------';
        el=document.getElementById('pInviteCount');if(el)el.textContent=u.inviteCount||0;
        el=document.getElementById('mpChips');if(el)el.textContent=u.chips.toFixed(2);
        el=document.getElementById('mpLevel');if(el)el.textContent='Lv.'+u.level;
        el=document.getElementById('mLevelBadge');if(el){el.className='level-badge level-'+u.level;el.textContent='Lv.'+u.level;}
        el=document.getElementById('mExpValue');if(el)el.textContent=u.exp||0;
        el=document.getElementById('mExpBar');if(el)el.style.width=expPercent(u.exp||0)+'%';
        el=document.getElementById('mpAdCount');if(el)el.textContent=u.dailyAdCount+'/'+sys.maxAdPerDay;
        el=document.getElementById('mInviteCode');if(el)el.textContent=u.inviteCode||'------';
        el=document.getElementById('mWatchAdBtn');if(el)el.textContent='看广告领'+sys.adReward+'筹码';
        var coupons=KL.getCoupons().filter(function(c){return c.userId==u.id&&!c.used});
        el=document.getElementById('pCouponCount');if(el)el.textContent=coupons.length;
        el=document.getElementById('mpCouponCount');if(el)el.textContent=coupons.length;
        renderProfileAvatars(u.avatar);
        loadProfileCoupons();loadProfilePositions();loadPCProfileData();
        updateTradePreview();KL.checkLiquidation();
    }

    function renderNavAvatar(avatarUrl){
        var els=['navAvatarSmall'];
        els.forEach(function(id){
            var el=document.getElementById(id);if(!el)return;
            if(avatarUrl){el.innerHTML='<img src="'+avatarUrl+'" style="width:100%;height:100%;object-fit:cover;">';}
            else{el.innerHTML='<span style="font-size:24px;">👤</span>';}
        });
    }
    function renderProfileAvatars(avatarUrl){
        var els=['profileAvatarLarge','mProfileAvatar'];
        els.forEach(function(id){
            var el=document.getElementById(id);if(!el)return;
            if(avatarUrl){el.innerHTML='<img src="'+avatarUrl+'" style="width:100%;height:100%;object-fit:cover;">';}
            else{var sz=id==='profileAvatarLarge'?'36px':'32px';el.innerHTML='<span style="font-size:'+sz+';">👤</span>';}
        });
    }

    // ===== 评价按钮 =====
    function renderEvalButtons(containerId){
        var el=document.getElementById(containerId);if(!el)return;
        var html='';
        var types=['5star','4star','3star','2star','1star','bad'];
        types.forEach(function(t){
            var w=KL.EVAL_WEIGHTS[t];
            var isActive=selectedEvalType===t;
            var cls='star-btn'+(t==='bad'?' star-bad':'')+(isActive?' active':'');
            html+='<div class="'+cls+'" onclick="window._selectEval(\''+t+'\')" title="权重:'+w.base+' 经验:'+w.exp+'"><div style="font-size:14px;">'+w.icon+'</div><div style="font-size:9px;color:#94A3B8;">'+w.label+'</div></div>';
        });
        html+='<button class="btn-gold text-xs px-3 py-2" onclick="window._submitSelectedEval()" style="min-height:48px;">提交</button>';
        el.innerHTML=html;
    }
    window._selectEval=function(type){selectedEvalType=type;renderEvalButtons('pcEvalBtns');};
    window._submitSelectedEval=function(){
        if(!selectedEvalType){KL.toast('请先选择评价类型');return;}
        if(!selectedMerchantId)return;
        var u=KL.getCurUser();if(!u)return;
        var result=KL.submitEvalFull(u.id,selectedMerchantId,selectedEvalType);
        KL.toast(result.msg);
        if(result.success){
            if(result.expGain>0){
                var newLevel=KL.calcUserLevel((u.exp||0)+result.expGain);
                if(newLevel>u.level){setTimeout(function(){KL.toast('🎉 升级到 Lv.'+newLevel+'！');KL.confetti();},500);}
            }
            selectedEvalType=null;
            selectMerchant(selectedMerchantId);KL.checkLiquidation();refreshUserInfo();
            if(currentMobileTab==='merchants'){var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(m)renderMobileDetail(m);}
            var mdPage=document.getElementById('merchantDetailPage');if(mdPage&&mdPage.style.display!=='none')goToMerchantDetail();
        }
    };

    // ===== 个人中心 =====
    window.openProfileCenter=function(){
        var u=KL.getCurUser();if(!u)return;
        var nickEl=document.getElementById('editNickname');if(nickEl)nickEl.value=u.nickname||'';
        var sigEl=document.getElementById('editSignature');if(sigEl)sigEl.value=u.signature||'';
        loadPCProfileData();document.getElementById('profileModal').style.display='flex';
    };
    window.closeProfileCenter=function(){document.getElementById('profileModal').style.display='none';};
    window.triggerAvatarUpload=function(){document.getElementById('avatarInput').click();};
    window.handleAvatarUpload=function(event){
        var file=event.target.files[0];if(!file)return;
        if(file.size>2*1024*1024){KL.toast('图片不能超过2MB');return;}
        var reader=new FileReader();
        reader.onload=function(e){KL.updateCurUser(function(u){u.avatar=e.target.result;});refreshUserInfo();KL.toast('头像更新成功！');};
        reader.readAsDataURL(file);
    };
    window.saveProfileInfo=function(){
        var nick=document.getElementById('editNickname').value.trim();
        var sig=document.getElementById('editSignature').value.trim();
        if(!nick){KL.toast('昵称不能为空');return;}
        KL.updateCurUser(function(u){u.nickname=nick;u.signature=sig;});
        refreshUserInfo();KL.toast('个人资料已保存！');
    };
    window.saveMobileProfile=function(){
        var nick=document.getElementById('mEditNickname').value.trim();
        var sig=document.getElementById('mEditSignature').value.trim();
        if(!nick){KL.toast('昵称不能为空');return;}
        KL.updateCurUser(function(u){u.nickname=nick;u.signature=sig;});
        refreshUserInfo();KL.toast('已保存！');
    };

    // ===== 邀请码 =====
    window.copyInviteCode=function(){
        var u=KL.getCurUser();if(!u||!u.inviteCode)return;
        if(navigator.clipboard){navigator.clipboard.writeText(u.inviteCode).then(function(){KL.toast('邀请码已复制！');});}
        else{KL.toast('邀请码: '+u.inviteCode);}
    };
    window.doUseInviteCode=function(){
        var codeEl=document.getElementById('pInputInviteCode')||document.getElementById('mInputInviteCode');
        if(!codeEl)return;
        var code=codeEl.value.trim();if(!code){KL.toast('请输入邀请码');return;}
        var result=KL.useInviteCode(code);
        KL.toast(result.msg);if(result.success){codeEl.value='';refreshUserInfo();}
    };

    function loadPCProfileData(){
        var u=KL.getCurUser();if(!u)return;
        var coupons=KL.getCoupons().filter(function(c){return c.userId==u.id&&!c.used});
        var couponEl=document.getElementById('pcCoupons');if(couponEl){
            if(!coupons.length){couponEl.innerHTML='<div class="text-txt2 text-center py-3 text-sm">暂无兑换券</div>';}
            else{var html='';coupons.forEach(function(c){var m=KL.getMerchants().find(function(x){return x.id==c.merchantId});html+='<div class="p-2 rounded-lg" style="background:#334155;"><div class="flex justify-between items-center mb-1"><span class="font-bold text-sm">'+(m?m.name:'未知')+'</span><span class="tag" style="background:#F59E0B;color:#000;">'+c.prize+'</span></div><div class="text-xs text-txt2">兑换码: <span class="font-mono c-gold">'+c.code+'</span></div><div class="text-xs text-txt2">有效期至: '+new Date(c.expireTime).toLocaleString()+'</div></div>';});couponEl.innerHTML=html;}
        }
        var posEl=document.getElementById('pcPositions');if(posEl){
            var positions=KL.getPositions().filter(function(p){return p.userId==u.id&&!p.closed});
            if(!positions.length){posEl.innerHTML='<div class="text-txt2 text-center py-3 text-sm">暂无持仓</div>';}
            else{var html='';positions.forEach(function(p){var m=KL.getMerchants().find(function(x){return x.id==p.merchantId});var markPrice=m?m.popularity:p.openPrice;var dirCls=p.direction==='long'?'c-up':'c-dn',dirTxt=p.direction==='long'?'多':'空';var amt=KL.getPosAmount(p);var pnl=KL.calcPosPnL(p,markPrice);var pnlCls=pnl>=0?'c-up':'c-dn';var liqP=KL.calcLiqPrice(p);html+='<div class="p-2 rounded mb-1" style="background:#334155;"><div class="flex justify-between text-sm"><span class="font-bold">'+(m?m.name:'?')+' <span class="'+dirCls+'">'+dirTxt+p.leverage+'x</span> 保证金:'+p.margin.toFixed(0)+'</span><span class="'+pnlCls+'">'+(pnl>=0?'+':'')+pnl.toFixed(2)+'</span></div><div class="text-xs text-txt2">爆仓价: '+liqP.toFixed(2)+'</div><button class="btn-ghost w-full py-0.5 text-xs mt-1" onclick="window._closePosition('+p.id+')">平仓</button></div>';});posEl.innerHTML=html;}
        }
    }

    // ===== 商家列表 =====
    function renderMerchantList(){
        var kw=(document.getElementById('searchInput').value||'').trim();
        var ms=KL.getMerchants().filter(function(m){return!kw||m.name.indexOf(kw)>=0});
        var html='';ms.forEach(function(m){
            html+='<div class="merchant-card'+(selectedMerchantId===m.id?' active':'')+'" onclick="window._selectMerchant('+m.id+')"><div class="flex justify-between items-center mb-1"><span class="font-bold text-sm">'+m.name+(m.verified?' <span class="text-blue-400">✓</span>':'')+'</span><span class="tag">'+KL.TYPE_NAMES[m.type]+'</span></div><div class="flex justify-between items-center text-xs"><span>人气: '+m.popularity.toFixed(2)+'</span><span class="'+KL.changeClass(m.dailyChange)+'">'+KL.fmtChange(m.dailyChange)+'</span></div></div>';
        });
        if(!html)html='<div class="text-txt2 text-center py-3 text-sm">暂无商家</div>';
        var el=document.getElementById('merchantList');if(el)el.innerHTML=html;
    }
    function renderMobileMerchantList(){
        var kw=(document.getElementById('mobileSearchInput').value||'').trim();
        var ms=KL.getMerchants().filter(function(m){return!kw||m.name.indexOf(kw)>=0});
        var html='';ms.forEach(function(m){
            html+='<div class="card cursor-pointer mb-2" onclick="window._selectMerchant('+m.id+');window._switchMobile(\'merchants\')"><div class="flex justify-between items-center mb-1"><span class="font-bold">'+m.name+(m.verified?' <span class="text-blue-400">✓</span>':'')+'</span><span class="tag">'+KL.TYPE_NAMES[m.type]+'</span></div><div class="flex justify-between items-center text-sm"><span>人气: '+m.popularity.toFixed(2)+'</span><span class="'+KL.changeClass(m.dailyChange)+'">'+KL.fmtChange(m.dailyChange)+'</span></div></div>';
        });
        if(!html)html='<div class="text-txt2 text-center py-3 text-sm">暂无商家</div>';
        var el=document.getElementById('mobileMerchantList');if(el)el.innerHTML=html;
    }

    // ===== 选中商家 =====
    function selectMerchant(id){
        selectedMerchantId=id;var m=KL.getMerchants().find(function(x){return x.id==id});if(!m)return;
        if(klineDataCache[m.id])delete klineDataCache[m.id];
        var sys=KL.getSystem();
        var limit=m.verified?(sys.maxDailyChangeVerified||10):(sys.maxDailyChangeNormal||20);
        var el;
        el=document.getElementById('detailAvatar');if(el)el.innerHTML=m.avatar?'<img src="'+m.avatar+'">':'<span style="font-size:20px;">🏪</span>';
        el=document.getElementById('detailName');if(el)el.textContent=m.name;
        el=document.getElementById('detailPop');if(el)el.textContent=m.popularity.toFixed(2);
        el=document.getElementById('detailChange');if(el){el.textContent=KL.fmtChange(m.dailyChange);el.className=KL.changeClass(m.dailyChange);}
        el=document.getElementById('detailLimit');if(el)el.textContent='±'+limit+'%';
        el=document.getElementById('detailLevel');if(el)el.textContent='Lv.'+m.level;
        el=document.getElementById('detailVerified');if(el)el.style.display=m.verified?'inline':'none';
        // 切换到交易视图
        var mv=document.getElementById('pcMerchantView');if(mv)mv.style.display='none';
        var tv=document.getElementById('pcTradeView');if(tv)tv.style.display='block';
        renderEvalButtons('pcEvalBtns');renderMerchantList();updateTradePreview();refreshPCPosArea();renderMiniKline(m);
        generateOrderBook(m);renderOrderBook(m);renderTradeEvals(id);
        startOrderBookRefresh(m);
    }
    window._selectMerchant=selectMerchant;

    // 返回商家列表
    window.backToMerchantList=function(){
        var mv=document.getElementById('pcMerchantView');if(mv)mv.style.display='block';
        var tv=document.getElementById('pcTradeView');if(tv)tv.style.display='none';
        stopOrderBookRefresh();
    };

    // ===== 盘口数据 =====
    function generateOrderBook(m){
        var basePrice=m.popularity;
        orderBook.asks=[];orderBook.bids=[];
        for(var i=0;i<5;i++){
            var askPrice=basePrice+(i+1)*0.05+Math.random()*0.03;
            var askQty=Math.random()*2000+200;
            orderBook.asks.push({price:askPrice.toFixed(2),qty:askQty.toFixed(0)});
        }
        orderBook.asks.reverse(); // 卖5在上，卖1在下
        for(var i=0;i<5;i++){
            var bidPrice=basePrice-(i+1)*0.05-Math.random()*0.03;
            bidPrice=Math.max(0.1,bidPrice);
            var bidQty=Math.random()*2000+200;
            orderBook.bids.push({price:bidPrice.toFixed(2),qty:bidQty.toFixed(0)});
        }
    }
    function renderOrderBook(m){
        var askEl=document.getElementById('askOrders');var bidEl=document.getElementById('bidOrders');
        if(!askEl||!bidEl)return;
        // 找最大量做bar宽度基准
        var maxQty=0;
        orderBook.asks.forEach(function(a){if(parseFloat(a.qty)>maxQty)maxQty=parseFloat(a.qty);});
        orderBook.bids.forEach(function(b){if(parseFloat(b.qty)>maxQty)maxQty=parseFloat(b.qty);});
        maxQty=Math.max(1,maxQty);
        // 卖盘
        var askHtml='';
        orderBook.asks.forEach(function(ask){
            var pct=(parseFloat(ask.qty)/maxQty*100).toFixed(0);
            askHtml+='<div class="ob-row"><span class="ob-price c-dn">'+ask.price+'</span><span class="ob-qty">'+ask.qty+'</span><div class="ob-bar-wrap"><div class="ob-bar ask" style="width:'+pct+'%"></div></div></div>';
        });
        askEl.innerHTML=askHtml;
        // 买盘
        var bidHtml='';
        orderBook.bids.forEach(function(bid){
            var pct=(parseFloat(bid.qty)/maxQty*100).toFixed(0);
            bidHtml+='<div class="ob-row"><span class="ob-price c-up">'+bid.price+'</span><span class="ob-qty">'+bid.qty+'</span><div class="ob-bar-wrap"><div class="ob-bar bid" style="width:'+pct+'%"></div></div></div>';
        });
        bidEl.innerHTML=bidHtml;
        // 当前价
        var priceEl=document.getElementById('obCurrentPrice');if(priceEl){priceEl.textContent=m.popularity.toFixed(2);priceEl.className='text-xl font-bold '+(m.dailyChange>=0?'c-up':'c-dn');}
        var changeEl=document.getElementById('obCurrentChange');if(changeEl){changeEl.textContent=KL.fmtChange(m.dailyChange);changeEl.className='text-sm ml-1 '+KL.changeClass(m.dailyChange);}
    }
    function startOrderBookRefresh(m){
        stopOrderBookRefresh();
        orderBookTimer=setInterval(function(){
            // 重新获取最新数据
            var latestM=KL.getMerchants().find(function(x){return x.id==m.id});
            if(latestM){generateOrderBook(latestM);renderOrderBook(latestM);}
        },3000);
    }
    function stopOrderBookRefresh(){
        if(orderBookTimer){clearInterval(orderBookTimer);orderBookTimer=null;}
    }

    // ===== 交易区评价列表 =====
    function renderTradeEvals(mid){
        var evals=KL.getEvals().filter(function(e){return e.merchantId==mid}).sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)});
        var el=document.getElementById('tradeEvalList');if(!el)return;
        if(!evals.length){el.innerHTML='<div class="text-txt2 text-sm text-center py-2">暂无评价</div>';return}
        var html='';evals.slice(0,5).forEach(function(e){
            var w=KL.EVAL_WEIGHTS[e.type];var icon=w?w.icon:(e.type==='good'?'👍':'👎');
            var cls=e.impact>=0?'c-up':'c-dn';
            html+='<div class="text-xs p-1.5 rounded" style="background:#334155;"><span class="font-bold">'+e.userName+'</span> '+icon+' <span class="'+cls+'">'+(e.impact>=0?'+':'')+e.impact.toFixed(2)+'</span></div>';
        });
        el.innerHTML=html;
    }

    // ===== K线周期切换 =====
    window.switchPeriod=function(period,btn){
        currentPeriod=period;btn.parentElement.querySelectorAll('.period-tag').forEach(function(t){t.classList.remove('active')});btn.classList.add('active');
        var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(m)renderKline(m);
    };

    // ===== K线渲染 =====
    function buildKlineOption(dd,isCandle,containerWidth){
        var labels=dd.map(function(x){return x.date});
        var series;
        if(isCandle){
            series=[{name:'K线',type:'candlestick',data:dd.map(function(x){return[x.open,x.close,x.low,x.high]}),itemStyle:{color:'#02C076',color0:'#F6465D',borderColor:'#02C076',borderColor0:'#F6465D'}}];
        }else{
            series=[{name:'人气',type:'line',data:dd.map(function(x){return x.value}),smooth:true,lineStyle:{color:'#F59E0B',width:2},areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(245,158,11,0.5)'},{offset:1,color:'rgba(245,158,11,0.1)'}])},itemStyle:{color:'#F59E0B'},symbol:'none'}];
        }
        var axisLabel={color:'#94A3B8',fontSize:10};
        if(currentPeriod==='intraday'){
            var intradayInterval=Math.max(1,Math.round(dd.length/24));
            axisLabel.interval=intradayInterval-1;
            axisLabel.formatter=function(v){if(v&&v.indexOf(':')>=0){var parts=v.split(':');if(parts[1]==='00')return parts[0]+':00';return '';}return v;};
        }else if(currentPeriod==='daily'){
            axisLabel.formatter=function(v){if(!v)return '';var parts=v.split('-');if(parts.length<3)return v;var day=parseInt(parts[2]);var d=new Date(v+'T00:00:00');if(day===1||d.getDay()===1)return (parseInt(parts[1]))+'-'+parts[2];return '';};
        }else if(currentPeriod==='weekly'){
            axisLabel.formatter=function(v){return v?v.substring(5):'';};
        }else{
            axisLabel.formatter=function(v){return v||'';};
        }
        var tooltipFmt=function(params){
            var idx=Array.isArray(params)?params[0].dataIndex:params.dataIndex;
            var d=dd[idx];if(!d)return '';
            var chg=d.open>0?((d.close-d.open)/d.open*100).toFixed(2):'0.00';
            var chgCls=parseFloat(chg)>=0?'#02C076':'#F6465D';
            var label=currentPeriod==='intraday'?'时间':'日期';
            return '<div style="color:#E5E7EB;font-size:12px;"><div style="margin-bottom:4px;">'+label+': '+d.date+'</div><div>开: '+d.open.toFixed(2)+' 收: <span style="color:'+chgCls+'">'+d.close.toFixed(2)+'</span></div><div>高: '+d.high.toFixed(2)+' 低: '+d.low.toFixed(2)+'</div><div>涨跌: <span style="color:'+chgCls+'">'+(parseFloat(chg)>=0?'+':'')+chg+'%</span></div></div>';
        };
        var dataZoom=[];
        var w=containerWidth||800;
        if(dd.length>30){dataZoom=[{type:'inside',start:Math.max(0,(1-60/dd.length)*100),end:100,zoomLock:false}];}
        return {
            tooltip:{trigger:'axis',axisPointer:{type:'cross'},backgroundColor:'rgba(30,41,59,.9)',borderColor:'#334155',textStyle:{color:'#E5E7EB',fontSize:12},formatter:tooltipFmt},
            grid:{left:'3%',right:'80px',bottom:dataZoom.length?'50px':'3%',top:'10px',containLabel:true},
            xAxis:{type:'category',boundaryGap:isCandle,data:labels,axisLine:{lineStyle:{color:'#334155'}},axisLabel:axisLabel,axisTick:{show:false}},
            yAxis:[{type:'value',scale:true,splitArea:{show:true,areaStyle:{color:['rgba(51,65,85,.3)','rgba(51,65,85,.1)']}},axisLine:{lineStyle:{color:'#334155'}},axisLabel:{color:'#94A3B8',fontSize:10},splitLine:{lineStyle:{color:'#334155'}}}],
            dataZoom:dataZoom,
            series:series
        };
    }
    function renderKline(m){
        var container=document.getElementById('klineChart');if(!container||container.offsetWidth===0)return;
        if(!klineDataCache[m.id])klineDataCache[m.id]={};
        var cache=klineDataCache[m.id];
        if(!cache[currentPeriod])cache[currentPeriod]=KL.generateKlineData(m,currentPeriod);
        var dd=cache[currentPeriod];
        if(chartInstance){chartInstance.dispose();chartInstance=null}
        chartInstance=echarts.init(container);
        var isCandle=currentPeriod!=='intraday';
        var opt=buildKlineOption(dd,isCandle,container.offsetWidth);
        var highs=dd.map(function(x){return x.high});var lows=dd.map(function(x){return x.low});
        var maxVal=dd.length?Math.max.apply(null,highs):0;var minVal=dd.length?Math.min.apply(null,lows):0;var curVal=dd.length?dd[dd.length-1].value:0;
        opt.yAxis.push({type:'value',scale:true,position:'right',axisLine:{show:false},axisTick:{show:false},axisLabel:{show:false},splitLine:{show:false},min:minVal-0.5,max:maxVal+0.5,axisPointer:{show:false}});
        opt.graphic=[{type:'group',right:10,top:5,children:[
            {type:'text',style:{text:'高: '+maxVal.toFixed(2),fill:'#F6465D',fontSize:11},left:0,top:0},
            {type:'text',style:{text:'低: '+minVal.toFixed(2),fill:'#02C076',fontSize:11},left:0,top:16},
            {type:'text',style:{text:'最新: '+curVal.toFixed(2),fill:'#F59E0B',fontSize:11,fontWeight:'bold'},left:0,top:32}
        ]}];
        chartInstance.setOption(opt);
    }
    function renderMobileKline(m){
        var mc=document.getElementById('mobileKline');if(!mc||mc.offsetWidth===0)return;
        if(!klineDataCache[m.id])klineDataCache[m.id]={};
        var cache=klineDataCache[m.id];if(!cache[currentPeriod])cache[currentPeriod]=KL.generateKlineData(m,currentPeriod);
        var dd=cache[currentPeriod];var isCandle=currentPeriod!=='intraday';
        if(mobileChartInstance){mobileChartInstance.dispose();mobileChartInstance=null}
        mobileChartInstance=echarts.init(mc);
        var opt=buildKlineOption(dd,isCandle,mc.offsetWidth);
        var highs=dd.map(function(x){return x.high});var lows=dd.map(function(x){return x.low});
        var maxVal=dd.length?Math.max.apply(null,highs):0;var minVal=dd.length?Math.min.apply(null,lows):0;var curVal=dd.length?dd[dd.length-1].value:0;
        opt.graphic=[{type:'group',right:8,top:3,children:[
            {type:'text',style:{text:'高: '+maxVal.toFixed(2),fill:'#F6465D',fontSize:10},left:0,top:0},
            {type:'text',style:{text:'低: '+minVal.toFixed(2),fill:'#02C076',fontSize:10},left:0,top:14},
            {type:'text',style:{text:'最新: '+curVal.toFixed(2),fill:'#F59E0B',fontSize:10,fontWeight:'bold'},left:0,top:28}
        ]}];
        opt.yAxis[0].axisLabel.fontSize=9;opt.xAxis.axisLabel.fontSize=9;
        mobileChartInstance.setOption(opt);
    }

    // ===== 评价列表（商家选择视图用） =====
    function renderEvals(mid){
        var evals=KL.getEvals().filter(function(e){return e.merchantId==mid}).sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)});
        var el=document.getElementById('evalList');if(!el)return;
        if(!evals.length){el.innerHTML='<div class="text-txt2 text-center py-3">暂无评价</div>';return}
        var html='';evals.forEach(function(e){
            var w=KL.EVAL_WEIGHTS[e.type];var icon=w?w.icon:(e.type==='good'?'👍':'👎');
            var cls=e.impact>=0?'c-up':'c-dn';var levelInfo=e.userLevel?' '+levelBadgeHTML(e.userLevel):'';
            html+='<div class="p-2 rounded-lg" style="background:#334155;"><div class="flex justify-between items-center mb-1"><span class="font-bold text-sm">'+e.userName+levelInfo+'</span><span class="'+cls+'">'+icon+' '+(e.impact>=0?'+':'')+e.impact.toFixed(2)+'</span></div><div class="text-xs text-txt2">'+new Date(e.createdAt).toLocaleString()+'</div></div>';
        });el.innerHTML=html;
    }
    function renderTestEval(m){
        var sys=KL.getSystem(),el=document.getElementById('testEvalArea');if(!el)return;if(!sys.testMode){el.innerHTML='';return}
        el.innerHTML='<div class="text-xs text-txt2 mb-1">🧪 测试模式快捷评价：</div><div class="flex gap-1 mt-1 flex-wrap">'+
        Object.keys(KL.EVAL_WEIGHTS).map(function(t){var w=KL.EVAL_WEIGHTS[t];return '<button class="test-btn px-2 py-1 text-xs" onclick="window._testEval('+m.id+',\''+t+'\')">'+w.icon+' '+w.label+'</button>';}).join('')+
        '</div>';
    }

    // ===== 商家详情页 =====
    window.goToMerchantDetail=function(){
        if(!selectedMerchantId)return;
        var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(!m)return;
        var el=document.getElementById('merchantDetailPage');
        var contentEl=document.getElementById('merchantDetailContent');if(!el||!contentEl)return;
        contentEl.innerHTML=renderMerchantDetailHTML(m);
        el.style.display='block';
        setTimeout(function(){
            var kc=document.getElementById('mdKlineChart');
            if(kc&&kc.offsetWidth>0){
                if(window.mdChartInst)window.mdChartInst.dispose();
                window.mdChartInst=echarts.init(kc);
                if(!klineDataCache[m.id])klineDataCache[m.id]={};
                var cache=klineDataCache[m.id];if(!cache[currentPeriod])cache[currentPeriod]=KL.generateKlineData(m,currentPeriod);
                var dd=cache[currentPeriod];var isCandle=currentPeriod!=='intraday';
                var opt=buildKlineOption(dd,isCandle,kc.offsetWidth);
                var highs=dd.map(function(x){return x.high});var lows=dd.map(function(x){return x.low});
                var maxVal=dd.length?Math.max.apply(null,highs):0;var minVal=dd.length?Math.min.apply(null,lows):0;var curVal=dd.length?dd[dd.length-1].value:0;
                opt.graphic=[{type:'group',right:10,top:5,children:[
                    {type:'text',style:{text:'高: '+maxVal.toFixed(2),fill:'#F6465D',fontSize:11},left:0,top:0},
                    {type:'text',style:{text:'低: '+minVal.toFixed(2),fill:'#02C076',fontSize:11},left:0,top:16},
                    {type:'text',style:{text:'最新: '+curVal.toFixed(2),fill:'#F59E0B',fontSize:11,fontWeight:'bold'},left:0,top:32}
                ]}];
                window.mdChartInst.setOption(opt);
            }
        },200);
    };
    window.closeMerchantDetail=function(){
        document.getElementById('merchantDetailPage').style.display='none';
        if(window.mdChartInst){window.mdChartInst.dispose();window.mdChartInst=null;}
    };
    function renderMerchantDetailHTML(m){
        var u=KL.getCurUser();var sys=KL.getSystem();var html='';
        var limit=m.verified?(sys.maxDailyChangeVerified||10):(sys.maxDailyChangeNormal||20);
        html+='<div class="card mb-4"><div class="flex items-center gap-4 mb-4 flex-wrap">';
        html+='<div class="avatar" style="width:64px;height:64px;">'+(m.avatar?'<img src="'+m.avatar+'">':'<span style="font-size:30px;">🏪</span>')+'</div>';
        html+='<div><h2 class="font-bold text-xl">'+m.name+(m.verified?' <span class="text-blue-400">✓ 已认证</span>':' <span class="text-txt2 text-sm">（普通商家）</span>')+'</h2>';
        html+='<div class="flex gap-3 text-sm mt-1"><span class="tag">'+KL.TYPE_NAMES[m.type]+'</span><span class="text-txt2">位置: '+(m.location||'未填写')+'</span></div>';
        html+='<div class="flex gap-3 mt-2 text-sm"><span>人气: <b>'+m.popularity.toFixed(2)+'</b></span><span class="'+KL.changeClass(m.dailyChange)+'">'+KL.fmtChange(m.dailyChange)+'</span><span>振幅: ±'+limit+'%</span><span class="c-gold">等级: Lv.'+m.level+'</span></div></div></div>';
        html+='<div id="mdKlineChart" style="width:100%;height:350px;"></div>';
        html+='<div class="flex justify-center gap-2 mt-3">';
        ['intraday','daily','weekly','monthly'].forEach(function(p){var labels={intraday:'分时',daily:'日K',weekly:'周K',monthly:'月K'};html+='<span class="period-tag'+(currentPeriod===p?' active':'')+'" data-period="'+p+'" onclick="switchMDPeriod(\''+p+'\',this)">'+labels[p]+'</span>';});
        html+='</div></div>';
        html+='<div class="card mb-4"><h3 class="font-bold mb-3">💬 全部用户评价</h3>';
        var evals=KL.getEvals().filter(function(e){return e.merchantId==m.id}).sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)});
        if(!evals.length){html+='<div class="text-txt2 text-center py-4">暂无评价</div>';}
        else{evals.forEach(function(e){var w=KL.EVAL_WEIGHTS[e.type];var icon=w?w.icon:(e.type==='good'?'👍':'👎');var cls=e.impact>=0?'c-up':'c-dn';var levelInfo=e.userLevel?' '+levelBadgeHTML(e.userLevel):'';html+='<div class="p-3 rounded-lg mb-2" style="background:#334155;"><div class="flex justify-between items-center"><span class="font-bold">'+e.userName+levelInfo+'</span><span class="'+cls+' font-bold">'+icon+' '+(e.impact>=0?'+':'')+e.impact.toFixed(2)+'</span></div><div class="text-xs text-txt2 mt-1">'+new Date(e.createdAt).toLocaleString()+'</div></div>';});}
        html+='<div class="mt-3"><div class="text-sm font-bold mb-2">选择评价：</div><div class="flex gap-1 flex-wrap">';
        ['5star','4star','3star','2star','1star','bad'].forEach(function(t){var w=KL.EVAL_WEIGHTS[t];var cls='star-btn'+(t==='bad'?' star-bad':'');html+='<div class="'+cls+'" onclick="window._submitEvalFromDetail('+m.id+',\''+t+'\')"><div style="font-size:14px;">'+w.icon+'</div><div style="font-size:9px;color:#94A3B8;">'+w.label+'</div></div>';});
        html+='</div></div>';
        if(sys.testMode){html+='<div class="flex gap-1 mt-2 flex-wrap">';Object.keys(KL.EVAL_WEIGHTS).forEach(function(t){var w=KL.EVAL_WEIGHTS[t];html+='<button class="test-btn px-3 py-1 text-xs" onclick="window._testEval('+m.id+',\''+t+'\');setTimeout(function(){goToMerchantDetail()},300);">'+w.icon+'</button>';});html+='</div>';}
        html+='</div>';return html;
    }
    window._submitEvalFromDetail=function(mid,evalType){
        var u=KL.getCurUser();if(!u)return;
        var result=KL.submitEvalFull(u.id,mid,evalType);KL.toast(result.msg);
        if(result.success){
            if(result.expGain>0){var newLevel=KL.calcUserLevel((u.exp||0)+result.expGain);if(newLevel>u.level){setTimeout(function(){KL.toast('🎉 升级到 Lv.'+newLevel+'！');KL.confetti();},500);}}
            selectMerchant(mid);KL.checkLiquidation();goToMerchantDetail();refreshUserInfo();
        }
    };
    window.switchMDPeriod=function(period,btn){
        currentPeriod=period;btn.parentElement.querySelectorAll('.period-tag').forEach(function(t){t.classList.remove('active')});btn.classList.add('active');
        if(selectedMerchantId){var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(m)goToMerchantDetail();}
    };

    // ===== 持仓/交易 =====
    function loadProfilePositions(){
        var u=KL.getCurUser();if(!u)return;
        var positions=KL.getPositions().filter(function(p){return p.userId==u.id&&!p.closed});
        var el=document.getElementById('mProfilePositions');if(!el)return;
        if(!positions.length){el.innerHTML='<div class="text-txt2 text-center">暂无持仓</div>';return}
        var html='';positions.forEach(function(p){var m=KL.getMerchants().find(function(x){return x.id==p.merchantId});var markPrice=m?m.popularity:p.openPrice;var dirCls=p.direction==='long'?'c-up':'c-dn',dirTxt=p.direction==='long'?'多':'空';var amt=KL.getPosAmount(p);var pnl=KL.calcPosPnL(p,markPrice);var pnlCls=pnl>=0?'c-up':'c-dn';var liqP=KL.calcLiqPrice(p);html+='<div class="p-2 rounded mb-1" style="background:#334155;"><div class="flex justify-between text-sm"><span class="font-bold">'+(m?m.name:'?')+' <span class="'+dirCls+'">'+dirTxt+p.leverage+'x</span></span><span class="'+pnlCls+'">'+(pnl>=0?'+':'')+pnl.toFixed(2)+'</span></div><div class="text-xs text-txt2">保证金:'+p.margin.toFixed(0)+' | 爆仓价:'+liqP.toFixed(2)+'</div><button class="btn-ghost w-full py-0.5 text-xs mt-1" onclick="window._closePosition('+p.id+')">平仓</button></div>';});el.innerHTML=html;
    }
    function updateTradePreview(){
        var amtEl=document.getElementById('tradeAmount');var amt=amtEl?parseFloat(amtEl.value)||0:0;
        var m=selectedMerchantId?KL.getMerchants().find(function(x){return x.id==selectedMerchantId}):null;
        var price=m?m.popularity:0;var sys=KL.getSystem();
        var margin=amt;
        var nominalAmt=amt*currentLeverage;
        var fee=margin*(sys.feeRate||0.01);
        var el;
        el=document.getElementById('posMargin');if(el)el.textContent=margin>0?margin.toFixed(2):'0.00';
        el=document.getElementById('posValue');if(el)el.textContent=nominalAmt>0?nominalAmt.toFixed(2):'0.00';
        el=document.getElementById('feePreview');if(el){
            if(margin>0){el.innerHTML='<div class="text-xs text-txt2">手续费(1%): '+fee.toFixed(2)+' | 总扣款: '+(margin+fee).toFixed(2)+' | 名义持仓: '+nominalAmt.toFixed(2)+'</div>';}
            else{el.innerHTML='';}
        }
        // 爆仓价
        if(amt>0&&price>0){
            var liqLong=price*(1-1/currentLeverage);
            var liqShort=price*(1+1/currentLeverage);
            var minPop=KL.getSystem().minPopularity||0.1;
            liqLong=Math.max(minPop,liqLong);
            el=document.getElementById('liqPriceLong');if(el)el.textContent=liqLong.toFixed(2);
            el=document.getElementById('liqPriceShort');if(el)el.textContent=liqShort.toFixed(2);
        }else{
            el=document.getElementById('liqPriceLong');if(el)el.textContent='--';
            el=document.getElementById('liqPriceShort');if(el)el.textContent='--';
        }
        // 开仓按钮状态
        var btnLong=document.getElementById('btnOpenLong');var btnShort=document.getElementById('btnOpenShort');
        var u=KL.getCurUser();
        if(u&&margin>0){
            var totalCost=margin+fee;
            if(totalCost>u.chips){
                if(btnLong){btnLong.style.opacity='.4';btnLong.style.pointerEvents='none';}
                if(btnShort){btnShort.style.opacity='.4';btnShort.style.pointerEvents='none';}
            }else{
                if(btnLong){btnLong.style.opacity='1';btnLong.style.pointerEvents='auto';}
                if(btnShort){btnShort.style.opacity='1';btnShort.style.pointerEvents='auto';}
            }
        }else{
            if(btnLong){btnLong.style.opacity='1';btnLong.style.pointerEvents='auto';}
            if(btnShort){btnShort.style.opacity='1';btnShort.style.pointerEvents='auto';}
        }
    }
    function renderExchangePanel(m){/* 保留但不在交易视图显示 */}

    // ===== 移动端详情 =====
    function renderMobileDetail(m){
        var el=document.getElementById('mobileMerchantDetail');if(!el)return;
        var sys=KL.getSystem();var u=KL.getCurUser();
        var limit=m.verified?(sys.maxDailyChangeVerified||10):(sys.maxDailyChangeNormal||20);
        var html='<div class="card mb-3"><div class="flex items-center gap-2 mb-2"><div class="avatar">'+(m.avatar?'<img src="'+m.avatar+'">':'<span style="font-size:20px;">🏪</span>')+'</div><div><h2 class="font-bold text-base">'+m.name+(m.verified?' <span class="text-blue-400">✓</span>':'')+'</h2><div class="flex gap-2 text-xs mt-1"><span>人气: '+m.popularity.toFixed(2)+'</span><span class="'+KL.changeClass(m.dailyChange)+'">'+KL.fmtChange(m.dailyChange)+'</span><span>振幅: ±'+limit+'%</span></div></div></div>';
        // 评价
        html+='<div class="mb-2"><div class="text-xs font-bold mb-1">选择评价：</div><div class="flex gap-1 flex-wrap">';
        ['5star','4star','3star','2star','1star','bad'].forEach(function(t){var w=KL.EVAL_WEIGHTS[t];var cls='star-btn'+(t==='bad'?' star-bad':'');html+='<div class="'+cls+'" onclick="window._submitEvalFromDetail('+m.id+',\''+t+'\')" style="min-width:40px;padding:3px 4px;"><div style="font-size:12px;">'+w.icon+'</div><div style="font-size:8px;color:#94A3B8;">'+w.label+'</div></div>';});
        html+='</div></div>';
        html+='<div id="mobileKline" style="width:100%;height:220px;"></div>';
        html+='<div class="flex justify-center gap-2 mt-2" id="mPeriodBar"><span class="period-tag'+(currentPeriod==='intraday'?' active':'')+'" data-period="intraday" onclick="window._switchPeriodMobile(\'intraday\',this)">分时</span><span class="period-tag'+(currentPeriod==='daily'?' active':'')+'" data-period="daily" onclick="window._switchPeriodMobile(\'daily\',this)">日K</span><span class="period-tag'+(currentPeriod==='weekly'?' active':'')+'" data-period="weekly" onclick="window._switchPeriodMobile(\'weekly\',this)">周K</span><span class="period-tag'+(currentPeriod==='monthly'?' active':'')+'" data-period="monthly" onclick="window._switchPeriodMobile(\'monthly\',this)">月K</span></div></div>';
        // 移动端盘口
        html+='<div class="card mb-3"><h3 class="font-bold text-sm mb-2">盘口</h3>';
        html+='<div class="text-center py-1 mb-1"><span class="text-lg font-bold '+(m.dailyChange>=0?'c-up':'c-dn')+'">'+m.popularity.toFixed(2)+'</span> <span class="'+KL.changeClass(m.dailyChange)+'">'+KL.fmtChange(m.dailyChange)+'</span></div>';
        html+='<div class="grid grid-cols-2 gap-2 text-xs"><div><div class="text-txt2 mb-1">卖盘</div>';
        orderBook.asks.forEach(function(ask){html+='<div class="flex justify-between c-dn"><span>'+ask.price+'</span><span>'+ask.qty+'</span></div>';});
        html+='</div><div><div class="text-txt2 mb-1">买盘</div>';
        orderBook.bids.forEach(function(bid){html+='<div class="flex justify-between c-up"><span>'+bid.price+'</span><span>'+bid.qty+'</span></div>';});
        html+='</div></div></div>';
        // 交易区
        html+='<div class="card mb-3"><h3 class="font-bold text-sm mb-2">永续合约</h3>';
        var mPositions=KL.getPositions().filter(function(p){return p.userId==u.id&&!p.closed&&p.merchantId==m.id});
        if(mPositions.length){
            var mTotalPnl=0;var mTotalMargin=0;
            mPositions.forEach(function(p){var pnl=KL.calcPosPnL(p,m.popularity);mTotalPnl+=pnl;mTotalMargin+=p.margin;});
            var mPnlCls=mTotalPnl>=0?'c-up':'c-dn';
            html+='<div class="p-2 rounded text-xs mb-2" style="background:#334155;"><div class="flex justify-between items-center"><span class="text-txt2">持仓收益</span><span class="font-bold '+mPnlCls+'">'+(mTotalPnl>=0?'+':'')+mTotalPnl.toFixed(2)+'</span></div></div>';
        }
        html+='<div class="text-xs text-txt2 mb-1">杠杆倍数</div><div class="flex gap-1 mb-2 flex-wrap" id="mLeverageBar">';
        [1,5,10,20,50].forEach(function(l){html+='<button class="lev-btn'+(currentLeverage===l?' active':'')+'" data-lev="'+l+'" onclick="window._setLevMobile('+l+')">'+l+'x</button>';});
        html+='</div>';
        html+='<input type="number" class="inp mb-2" id="mobileTradeAmt" placeholder="输入保证金（本金）" style="font-size:13px;padding:8px;" oninput="window._updateMobileTradePreview()">';
        html+='<div class="flex gap-1 mb-2"><button class="pct-btn" onclick="window._setTradePctMobile(25)">25%</button><button class="pct-btn" onclick="window._setTradePctMobile(50)">50%</button><button class="pct-btn" onclick="window._setTradePctMobile(75)">75%</button><button class="pct-btn" onclick="window._setTradePctMobile(100)">100%</button></div>';
        html+='<div id="mTradeFeeInfo" class="text-xs text-txt2 mb-2"></div>';
        var positions=KL.getPositions().filter(function(p){return p.userId==u.id&&!p.closed&&p.merchantId==m.id});
        html+='<div class="flex gap-2"><button class="btn-up flex-1 py-2 text-sm" onclick="window._submitTradeMobile('+m.id+',\'long\')">开多</button><button class="btn-dn flex-1 py-2 text-sm" onclick="window._submitTradeMobile('+m.id+',\'short\')">开空</button>'+(positions.length?'<button class="flex-1 py-2 text-sm rounded cursor-pointer border-none" style="background:#3B82F6;color:#fff;" onclick="window._mClosePos('+positions[0].id+')">平仓</button>':'')+'</div></div>';
        // 持仓
        if(positions.length){
            html+='<div class="card mb-3"><h3 class="font-bold text-sm mb-2">当前持仓</h3>';
            positions.forEach(function(p){
                var markPrice=m.popularity;var dirCls=p.direction==='long'?'c-up':'c-dn',dirTxt=p.direction==='long'?'多':'空';
                var pnl=KL.calcPosPnL(p,markPrice);var pnlCls=pnl>=0?'c-up':'c-dn';
                var liqP=KL.calcLiqPrice(p);
                html+='<div class="p-2 rounded mb-2" style="background:#334155;"><div class="flex justify-between text-sm"><span class="font-bold"><span class="'+dirCls+'">'+dirTxt+p.leverage+'x</span> 保证金:'+p.margin.toFixed(0)+'</span><span class="'+pnlCls+' font-bold">'+(pnl>=0?'+':'')+pnl.toFixed(2)+'</span></div><div class="text-xs mt-1"><span class="text-txt2">爆仓价:</span><span class="c-dn">'+liqP.toFixed(2)+'</span></div></div>';
            });
            html+='</div>';
        }
        // 评价
        html+='<div class="card mb-3"><h3 class="font-bold text-sm mb-2">商家评价</h3>';
        var evals=KL.getEvals().filter(function(e){return e.merchantId==m.id}).sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)});
        if(!evals.length)html+='<div class="text-txt2 text-center py-2">暂无评价</div>';
        else evals.slice(0,5).forEach(function(e){var w=KL.EVAL_WEIGHTS[e.type];var icon=w?w.icon:(e.type==='good'?'👍':'👎');var cls=e.impact>=0?'c-up':'c-dn';html+='<div class="p-2 rounded mb-1" style="background:#334155;"><div class="flex justify-between text-sm"><span>'+e.userName+'</span><span class="'+cls+'">'+icon+' '+(e.impact>=0?'+':'')+e.impact.toFixed(2)+'</span></div></div>';});
        if(sys.testMode){html+='<div class="flex gap-1 mt-2 flex-wrap">';Object.keys(KL.EVAL_WEIGHTS).forEach(function(t){var w=KL.EVAL_WEIGHTS[t];html+='<button class="test-btn flex-1 py-1 text-xs" onclick="window._testEval('+m.id+',\''+t+'\')">'+w.icon+'</button>';});html+='</div>';}
        html+='</div>';
        el.innerHTML=html;
        setTimeout(function(){renderMobileKline(m);},150);
    }
    function loadProfileCoupons(){var u=KL.getCurUser();if(!u)return;var coupons=KL.getCoupons().filter(function(c){return c.userId==u.id&&!c.used});var el=document.getElementById('mProfileCoupons');if(!el)return;if(!coupons.length){el.innerHTML='<div class="text-txt2 text-center">暂无兑换券</div>';return}var html='';coupons.forEach(function(c){var m=KL.getMerchants().find(function(x){return x.id==c.merchantId});html+='<div class="p-2 rounded-lg" style="background:#334155;"><div class="flex justify-between items-center mb-1"><span class="font-bold">'+(m?m.name:'未知')+'</span><span class="tag" style="background:#F59E0B;color:#000;">'+c.prize+'</span></div><div class="text-xs text-txt2">兑换码: '+c.code+'</div></div>';});el.innerHTML=html;}

    // ===== 移动端导航 =====
    window.switchMobile=function(tab){
        currentMobileTab=tab;
        document.querySelectorAll('.mobile-page').forEach(function(el){el.style.display='none'});
        var pageId='mobile'+tab.charAt(0).toUpperCase()+tab.slice(1);var page=document.getElementById(pageId);if(page)page.style.display='block';
        document.querySelectorAll('.mobile-nav-btn').forEach(function(btn){btn.style.color=btn.getAttribute('data-tab')===tab?'#F59E0B':'#94A3B8';});
        if(tab==='home')renderMobileMerchantList();
        if(tab==='profile'){refreshUserInfo();loadPCProfileData();}
        if(tab==='merchants'&&selectedMerchantId){var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(m){generateOrderBook(m);renderMobileDetail(m);}}
    };
    window._switchMobile=window.switchMobile;
    window._switchPeriodMobile=function(period,btn){currentPeriod=period;btn.parentElement.querySelectorAll('.period-tag').forEach(function(t){t.classList.remove('active')});btn.classList.add('active');var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(m)renderMobileDetail(m);};

    // ===== 交易控制 =====
    window.setLeverage=function(lev){currentLeverage=lev;document.querySelectorAll('#leverageBar .lev-btn').forEach(function(b){b.className=b.getAttribute('data-lev')==lev?'lev-btn active':'lev-btn';});updateTradePreview();};
    window._setLevMobile=function(lev){currentLeverage=lev;if(currentMobileTab==='merchants'&&selectedMerchantId){var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(m)renderMobileDetail(m);}updateTradePreview();};

    // ===== PC端持仓区 =====
    function refreshPCPosArea(){
        var u=KL.getCurUser();var listEl=document.getElementById('pcPosList');var countEl=document.getElementById('pcPosCount');
        if(!listEl||!u){if(listEl)listEl.innerHTML='<div class="text-txt2 text-sm text-center py-3">暂无持仓</div>';if(countEl)countEl.textContent='0仓';return;}
        var positions=KL.getPositions().filter(function(p){return p.userId==u.id&&!p.closed&&p.merchantId==selectedMerchantId});
        if(!positions.length){listEl.innerHTML='<div class="text-txt2 text-sm text-center py-3">暂无持仓</div>';if(countEl)countEl.textContent='0仓';return;}
        if(countEl)countEl.textContent=positions.length+'仓';
        var html='';positions.forEach(function(p){
            var m=KL.getMerchants().find(function(x){return x.id==p.merchantId});var markPrice=m?m.popularity:p.openPrice;
            var dirCls=p.direction==='long'?'c-up':'c-dn',dirTxt=p.direction==='long'?'多':'空';
            var pnl=KL.calcPosPnL(p,markPrice);var pnlCls=pnl>=0?'c-up':'c-dn';
            var liqP=KL.calcLiqPrice(p);
            html+='<div class="p-2 rounded text-xs mb-1" style="background:#334155;"><div class="flex justify-between items-center"><span><span class="'+dirCls+' font-bold">'+dirTxt+p.leverage+'x</span> 保证金:'+p.margin.toFixed(2)+'</span><span class="'+pnlCls+' font-bold">'+(pnl>=0?'+':'')+pnl.toFixed(2)+'</span></div><div class="flex justify-between items-center mt-1"><span class="text-txt2">爆仓价:'+liqP.toFixed(2)+'</span><button class="btn-ghost text-xs px-2 py-0.5" onclick="window._closePosition('+p.id+')">平仓</button></div></div>';
        });
        listEl.innerHTML=html;
    }

    // ===== 通用平仓 =====
    function doClosePosition(pos,closeAmt){
        var totalAmt=KL.getPosAmount(pos);
        if(closeAmt>totalAmt){KL.toast('平仓金额不能超过持仓金额');return;}
        var m=KL.getMerchants().find(function(x){return x.id===pos.merchantId});var markPrice=m?m.popularity:pos.openPrice;
        var isFull=closeAmt>=totalAmt;
        var fullPnl=KL.calcPosPnL(pos,markPrice);
        var pnl=isFull?fullPnl:fullPnl*(closeAmt/totalAmt);
        var positions=KL.getPositions();
        if(isFull){
            var idx=positions.findIndex(function(p){return p.id===pos.id});if(idx<0)return;
            positions[idx].closed=true;positions[idx].closePrice=markPrice;positions[idx].closeTime=new Date().toISOString();positions[idx].pnl=pnl;
            var returnAmt=pos.margin+pnl;
            KL.updateCurUser(function(u){u.chips+=returnAmt;});
        }else{
            var ratio=closeAmt/totalAmt;
            var releaseMargin=pos.margin*ratio;
            pos.quantity-=closeAmt;pos.margin-=releaseMargin;
            if(pos.openAmount)pos.openAmount-=closeAmt;
            KL.updateCurUser(function(u){u.chips+=releaseMargin+pnl;});
        }
        KL.savePositions(positions);
        refreshUserInfo();refreshPCPosArea();
        if(selectedMerchantId)selectMerchant(selectedMerchantId);
        KL.toast('平仓成功！盈亏: '+(pnl>=0?'+':'')+pnl.toFixed(2)+(isFull?'':' (部分)'));
    }

    // ===== 广告 =====
    window.watchAd=function(){var u=KL.getCurUser(),sys=KL.getSystem();KL.resetDailyAd();u=KL.getCurUser();if(u.dailyAdCount>=sys.maxAdPerDay){KL.toast('今日广告次数已用完');return}KL.toast('广告播放中...');setTimeout(function(){KL.updateCurUser(function(usr){usr.chips+=sys.adReward;usr.dailyAdCount+=1;usr.exp=(usr.exp||0)+10;usr.level=KL.calcUserLevel(usr.exp);});refreshUserInfo();KL.toast('获得'+sys.adReward+'筹码 + 10经验！');},2000);};

    // ===== 创建商家 =====
    window.showCreateModal=function(){document.getElementById('createModal').style.display='flex';document.getElementById('newBizName').value='';document.getElementById('newBizType').value='1';document.getElementById('newBizLocation').value='';document.getElementById('newBizVerified').checked=false;};
    window.hideCreateModal=function(){document.getElementById('createModal').style.display='none';};
    window.createMerchant=function(){
        var name=document.getElementById('newBizName').value.trim(),type=parseInt(document.getElementById('newBizType').value),loc=document.getElementById('newBizLocation').value.trim(),verified=document.getElementById('newBizVerified').checked;
        if(!name){KL.toast('请输入商家名称');return}
        var sys=KL.getSystem(),ms=KL.getMerchants();
        var initPop=sys.initPopularity||50;
        var limit=verified?(sys.maxDailyChangeVerified||10):(sys.maxDailyChangeNormal||20);
        ms.push({id:Date.now(),name:name,type:type,location:loc,popularity:initPop,yesterdayPop:initPop,dailyChange:0,limit:limit,level:1,exp:0,verified:verified,avatar:null,prizeConfig:{level1:{cost:1000,prizes:['矿泉水','抽纸','湿巾']},level2:{cost:5000,prizes:['自行车','电饭煲','行李箱']}}});
        KL.saveMerchants(ms);window.hideCreateModal();renderMerchantList();renderMobileMerchantList();KL.toast('商家创建成功！');
    };

    // ===== 测试评价 =====
    window._testEval=function(mid,type){
        var u=KL.getCurUser();if(!u)return;
        var result=KL.submitEvalFull(u.id,mid,type);
        KL.toast(result.msg);
        if(result.success){
            if(result.expGain>0){var newLevel=KL.calcUserLevel((u.exp||0)+result.expGain);if(newLevel>u.level){setTimeout(function(){KL.toast('🎉 升级到 Lv.'+newLevel+'！');KL.confetti();},500);}}
            selectMerchant(mid);KL.checkLiquidation();refreshUserInfo();
            if(currentMobileTab==='merchants'){var m=KL.getMerchants().find(function(x){return x.id==mid});if(m)renderMobileDetail(m);}
            var mdPage=document.getElementById('merchantDetailPage');if(mdPage&&mdPage.style.display!=='none')goToMerchantDetail();
        }
    };

    // ===== 交易 =====
    window.setTradePct=function(pct){var u=KL.getCurUser();var sys=KL.getSystem();var feeRate=sys.feeRate||0.01;var maxAmt=Math.floor(u.chips/(1+feeRate)*pct/100);document.getElementById('tradeAmount').value=maxAmt;updateTradePreview();};
    window._setTradePctMobile=function(pct){
        var u=KL.getCurUser();if(!u)return;
        var sys=KL.getSystem();var feeRate=sys.feeRate||0.01;
        var maxAmt=Math.floor(u.chips/(1+feeRate)*pct/100);
        if(maxAmt<1)maxAmt=1;
        var el=document.getElementById('mobileTradeAmt');
        if(el){el.value=maxAmt;}
        window._updateMobileTradePreview();
    };

    window.submitTrade=function(direction){
        if(!selectedMerchantId)return;var u=KL.getCurUser(),m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(!m)return;
        var amt=parseInt(document.getElementById('tradeAmount').value);if(!amt||amt<=0){KL.toast('请输入有效金额');return}
        var result=KL.openPosition(u.id,selectedMerchantId,direction,currentLeverage,currentMarginMode,amt);
        KL.toast(result.msg);
        if(result.success){document.getElementById('tradeAmount').value='';refreshUserInfo();selectMerchant(selectedMerchantId);}
    };
    window._submitTradeMobile=function(mid,direction){
        var u=KL.getCurUser(),m=KL.getMerchants().find(function(x){return x.id==mid});if(!m)return;
        var el=document.getElementById('mobileTradeAmt');var amt=el?parseInt(el.value):0;if(!amt||amt<=0){KL.toast('请输入有效金额');return}
        var result=KL.openPosition(u.id,mid,direction,currentLeverage,currentMarginMode,amt);
        KL.toast(result.msg);
        if(result.success){refreshUserInfo();var mm=KL.getMerchants().find(function(x){return x.id==mid});if(mm)renderMobileDetail(mm);}
    };

    // ===== 平仓弹窗 =====
    window._closePosition=function(posId){
        var positions=KL.getPositions();var pos=positions.find(function(p){return p.id===posId});if(!pos||pos.closed)return;
        var m=KL.getMerchants().find(function(x){return x.id===pos.merchantId});var markPrice=m?m.popularity:pos.openPrice;
        var amt=KL.getPosAmount(pos);var pnl=KL.calcPosPnL(pos,markPrice);var liqP=KL.calcLiqPrice(pos);
        var infoEl=document.getElementById('closePosInfo');
        infoEl.innerHTML='<div class="flex justify-between"><span class="text-txt2">方向</span><span class="'+(pos.direction==='long'?'c-up':'c-dn')+'">'+(pos.direction==='long'?'多':'空')+pos.leverage+'x</span></div><div class="flex justify-between"><span class="text-txt2">保证金</span><span>'+pos.margin.toFixed(2)+'</span></div><div class="flex justify-between"><span class="text-txt2">开仓价</span><span>'+pos.openPrice.toFixed(2)+'</span></div><div class="flex justify-between"><span class="text-txt2">当前价</span><span>'+markPrice.toFixed(2)+'</span></div><div class="flex justify-between"><span class="text-txt2">爆仓价</span><span class="c-dn">'+liqP.toFixed(2)+'</span></div><div class="flex justify-between"><span class="text-txt2">盈亏</span><span class="'+(pnl>=0?'c-up':'c-dn')+'">'+(pnl>=0?'+':'')+pnl.toFixed(2)+'</span></div>';
        document.getElementById('confirmCloseBtn').onclick=function(){
            doClosePosition(pos,amt);
            document.getElementById('closePosModal').style.display='none';
        };
        document.getElementById('closePosModal').style.display='flex';
    };

    // ===== 兑换 =====
    window._exchange=function(mid,level){var m=KL.getMerchants().find(function(x){return x.id==mid});if(!m)return;var cfg=level==1?m.prizeConfig.level1:m.prizeConfig.level2;var u=KL.getCurUser();if(u.chips<cfg.cost){KL.toast('筹码不足');return}var prize=cfg.prizes[Math.floor(Math.random()*cfg.prizes.length)];KL.updateCurUser(function(usr){usr.chips-=cfg.cost;});var code='KL'+Date.now().toString(36).toUpperCase()+Math.random().toString(36).substr(2,4).toUpperCase();var coupons=KL.getCoupons();coupons.push({id:Date.now(),userId:u.id,merchantId:mid,prize:prize,code:code,used:false,expireTime:new Date(Date.now()+7*86400000).toISOString(),createdAt:new Date().toISOString()});KL.saveCoupons(coupons);refreshUserInfo();KL.toast('兑换成功！获得: '+prize+'，兑换码: '+code);loadProfileCoupons();};

    window._updateMobileTradePreview=function(){
        var el=document.getElementById('mobileTradeAmt');if(!el)return;
        var amt=parseInt(el.value)||0;
        var m=selectedMerchantId?KL.getMerchants().find(function(x){return x.id==selectedMerchantId}):null;if(!m)return;
        var u=KL.getCurUser();var margin=amt;var nominalAmt=amt*currentLeverage;
        var feeEl=document.getElementById('mTradeFeeInfo');
        if(feeEl&&u&&amt>0){
            var fee=margin*(KL.getSystem().feeRate||0.01);var totalCost=margin+fee;
            feeEl.innerHTML='<span>保证金:'+margin.toFixed(2)+'</span> | <span>名义持仓:'+nominalAmt.toFixed(2)+'</span> | <span>手续费:'+fee.toFixed(2)+'</span>';
        }else if(feeEl){feeEl.innerHTML='';}
        updateTradePreview();
    };

    // ===== 移动端平仓 =====
    window._mClosePos=function(posId){
        var pos=KL.getPositions().find(function(p){return p.id===posId});if(!pos||pos.closed)return;
        var amt=KL.getPosAmount(pos);
        doClosePosition(pos,amt);
        if(selectedMerchantId){var mm=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(mm)renderMobileDetail(mm);}
    };

    function handleResize(){if(chartInstance)chartInstance.resize();if(mobileChartInstance)mobileChartInstance.resize();}

    // ===== K线弹窗 =====
    window.openKlineModal=function(){
        if(!selectedMerchantId)return;
        var m=KL.getMerchants().find(function(x){return x.id==selectedMerchantId});if(!m)return;
        document.getElementById('klineModal').style.display='flex';
        renderKline(m);
    };
    window.closeKlineModal=function(event){
        if(event&&event.target!==event.currentTarget)return;
        document.getElementById('klineModal').style.display='none';
    };

    // 迷你K线缩略图
    function renderMiniKline(m){
        var container=document.getElementById('navKlineMini');if(!container)return;
        container.style.display='block';
        if(!klineDataCache[m.id])klineDataCache[m.id]={};
        var cache=klineDataCache[m.id];
        if(!cache['intraday'])cache['intraday']=KL.generateKlineData(m,'intraday');
        var dd=cache['intraday'];
        var miniData=dd.length>60?dd.slice(-60):dd;
        var vals=miniData.map(function(x){return x.value});
        if(miniChartInstance){miniChartInstance.dispose();miniChartInstance=null;}
        miniChartInstance=echarts.init(document.getElementById('klineMiniChart'));
        var opt={
            tooltip:{show:false},
            grid:{left:0,right:0,top:2,bottom:2},
            xAxis:{type:'category',data:miniData.map(function(x){return x.date}),show:false},
            yAxis:{type:'value',show:false,scale:true},
            series:[{type:'line',data:vals,smooth:true,lineStyle:{color:'#F59E0B',width:1.5},symbol:'none',areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(245,158,11,0.4)'},{offset:1,color:'rgba(245,158,11,0.05)'}])}}]
        };
        miniChartInstance.setOption(opt);
    }

    // ===== 初始化 =====
    function init(){
        KL.initDB();KL.checkDailyReset();KL.resetDailyAd();refreshUserInfo();renderMerchantList();renderMobileMerchantList();
        var ms=KL.getMerchants();if(ms.length>0)renderEvals(ms[0].id);
        var tradeAmtEl=document.getElementById('tradeAmount');if(tradeAmtEl)tradeAmtEl.addEventListener('input',updateTradePreview);
        window.addEventListener('resize',handleResize);
        setInterval(function(){KL.checkLiquidation();refreshPCPosArea();},5000);
        if(window.innerWidth<768)switchMobile('home');
    }
    window.renderMerchantList=renderMerchantList;
    window.renderMobileMerchantList=renderMobileMerchantList;

    init();
})();
