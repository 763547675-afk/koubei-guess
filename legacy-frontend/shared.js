var KL=(function(){
    var K={MERCHANTS:'kl_m4',USERS:'kl_u4',SYSTEM:'kl_s4',CUR_UID:'kl_cu4',EVALS:'kl_e4',POSITIONS:'kl_p4',COUPONS:'kl_c4',VERIFY:'kl_v4',RISK_FUND:'kl_rf4',DAILY_STATE:'kl_ds4',KL_HISTORY:'kl_kh4',INVITE:'kl_inv4'};
    // ===== 冷启动检测 =====
    // 记录今日活跃用户ID（评价+交易都算），用于判断是否为单人环境
    var COLD_START_RATIO=0.01; // 冷启动时交易权重压到1%（±0.1%左右的涨跌幅）
    var TYPE_NAMES={1:'餐饮美食',2:'购物零售',3:'休闲娱乐',4:'生活服务',5:'其他'};

    // ===== 杠杆配置（最高50x） =====
    var INIT_MARGIN_RATE={1:1,5:0.2,10:0.1,20:0.05,50:0.02};
    var MAINT_RATIO=0.5;
    // 杠杆系数：影响交易权重
    var LEVERAGE_COEFF={1:1.0,5:1.0,10:1.5,20:2.0,50:3.0};

    // ===== 评价权重配置（需求2.1） =====
    // 合约单位配置：1张=0.001 BTC，1 BTC=50000筹码
    var CONTRACT_UNIT=0.001;  // 1张=0.001BTC
    var COIN_PRICE=50000;    // 1BTC=50000筹码
    var EVAL_WEIGHTS={
        '5star':{base:10,exp:10,label:'五星好评',icon:'⭐⭐⭐⭐⭐'},
        '4star':{base:8,exp:8,label:'四星好评',icon:'⭐⭐⭐⭐'},
        '3star':{base:5,exp:5,label:'三星好评',icon:'⭐⭐⭐'},
        '2star':{base:3,exp:3,label:'二星好评',icon:'⭐⭐'},
        '1star':{base:1,exp:1,label:'一星好评',icon:'⭐'},
        'bad':{base:-6,exp:0,label:'差评',icon:'👎'}
    };

    // ===== 用户等级系数（需求2.1） =====
    var USER_LEVEL_COEFF={1:1.0,2:1.2,3:1.5,4:2.0};
    // 用户升级所需经验值
    var USER_LEVEL_EXP={1:0,2:100,3:500,4:2000};

    // ===== 防刷规则（需求2.3） =====
    var EVAL_COOLDOWN_MS=10000;  // 10秒冷却
    var MAX_DAILY_EVAL_PER_MERCHANT=3;  // 单人单日单商家3次

    function getMaintRate(leverage){return(INIT_MARGIN_RATE[leverage]||1)*MAINT_RATIO;}
    function getLeverageCoeff(leverage){return LEVERAGE_COEFF[leverage]||1.0;}
    function getUserLevelCoeff(level){return USER_LEVEL_COEFF[level]||1.0;}

    function get(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}}
    function set(k,v){localStorage.setItem(k,JSON.stringify(v))}

    // ===== 获取用户等级（根据经验值自动计算） =====
    function calcUserLevel(exp){
        var level=1;
        if(exp>=USER_LEVEL_EXP[4])level=4;
        else if(exp>=USER_LEVEL_EXP[3])level=3;
        else if(exp>=USER_LEVEL_EXP[2])level=2;
        return level;
    }

    function initDB(){
        if(!get(K.MERCHANTS)){
            set(K.MERCHANTS,[
                {id:1,name:'快乐餐厅',type:1,location:'市中心',popularity:50,yesterdayPop:50,dailyChange:0,limit:10,level:1,exp:0,verified:true,avatar:null,
                 prizeConfig:{level1:{cost:1000,prizes:['矿泉水','抽纸','湿巾']},level2:{cost:5000,prizes:['自行车','电饭煲','行李箱']}}},
                {id:2,name:'优品超市',type:2,location:'城北',popularity:45,yesterdayPop:45,dailyChange:0,limit:20,level:1,exp:0,verified:false,avatar:null,
                 prizeConfig:{level1:{cost:800,prizes:['饮料','零食','日用品']},level2:{cost:4000,prizes:['电磁炉','电水壶','榨汁机']}}}
            ]);
        }
        if(!get(K.SYSTEM))set(K.SYSTEM,{
            initChips:10000,
            maxAdPerDay:8,
            adReward:500,
            initPopularity:50,
            minPopularity:0.1,
            maxDailyChangeVerified:10,
            maxDailyChangeNormal:20,
            feeRate:0.01,
            riskFundRate:0.5,
            systemTotalCap:10000,
            testMode:true,
            riskFund:10000
        });
        // 确保已有配置的systemTotalCap同步更新
        var sys=get(K.SYSTEM);
        if(!sys.systemTotalCap||sys.systemTotalCap>10000){
            sys.systemTotalCap=10000;saveSystem(sys);
        }
        if(!get(K.USERS)){
            var s=get(K.SYSTEM);
            var uid=Date.now();
            var code=genInviteCode();
            var u={id:uid,nickname:'测试用户',chips:s.initChips,dailyAdCount:0,adDate:new Date().toDateString(),exp:0,level:1,inviteCode:code,invitedBy:null,inviteCount:0};
            set(K.USERS,[u]);set(K.CUR_UID,u.id);
            // 注册邀请码到邀请表
            set(K.INVITE,[{code:code,userId:uid,createdAt:new Date().toISOString()}]);
        }
        if(!get(K.EVALS))set(K.EVALS,[]);
        if(!get(K.POSITIONS))set(K.POSITIONS,[]);
        if(!get(K.COUPONS))set(K.COUPONS,[]);
        if(!get(K.VERIFY))set(K.VERIFY,[]);
        if(!get(K.RISK_FUND))set(K.RISK_FUND,10000);
        if(!get(K.DAILY_STATE))set(K.DAILY_STATE,{date:new Date().toDateString(),dailyEvalWeights:{},dailyTradeWeights:{},activeUsers:[]});
        if(!get(K.KL_HISTORY))set(K.KL_HISTORY,{});
        if(!get(K.INVITE))set(K.INVITE,[]);
    }

    function genInviteCode(){
        var chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        var code='';for(var i=0;i<6;i++)code+=chars[Math.floor(Math.random()*chars.length)];
        return code;
    }

    function getMerchants(){return get(K.MERCHANTS)||[]}
    function saveMerchants(m){set(K.MERCHANTS,m)}
    function getSystem(){return get(K.SYSTEM)||{}}
    function saveSystem(s){set(K.SYSTEM,s)}
    function getUsers(){return get(K.USERS)||[]}
    function saveUsers(u){set(K.USERS,u)}
    function getCurUser(){var uid=get(K.CUR_UID);if(!uid)return null;var u=getUsers().find(function(u){return u.id==uid})||null;if(u){u.level=calcUserLevel(u.exp||0);}return u}
    function updateCurUser(fn){var us=getUsers(),uid=get(K.CUR_UID),i=us.findIndex(function(u){return u.id==uid});if(i<0)return;fn(us[i]);us[i].level=calcUserLevel(us[i].exp||0);saveUsers(us)}
    function updateMerchant(id,fn){var ms=getMerchants(),i=ms.findIndex(function(m){return m.id==id});if(i<0)return;fn(ms[i]);saveMerchants(ms)}
    function getEvals(){return get(K.EVALS)||[]}
    function saveEvals(e){set(K.EVALS,e)}
    function getPositions(){return get(K.POSITIONS)||[]}
    function savePositions(p){set(K.POSITIONS,p)}
    function getCoupons(){return get(K.COUPONS)||[]}
    function saveCoupons(c){set(K.COUPONS,c)}
    function getVerifyHistory(){return get(K.VERIFY)||[]}
    function saveVerifyHistory(v){set(K.VERIFY,v)}
    function getRiskFund(){return get(K.RISK_FUND)||0}
    function saveRiskFund(v){set(K.RISK_FUND,v)}
    function getDailyState(){return get(K.DAILY_STATE)||{}}
    function saveDailyState(s){set(K.DAILY_STATE,s)}
    function getKlHistory(){return get(K.KL_HISTORY)||{}}
    function saveKlHistory(h){set(K.KL_HISTORY,h)}

    function resetDailyAd(){var t=new Date().toDateString();updateCurUser(function(u){if(u.adDate!==t){u.dailyAdCount=0;u.adDate=t;}})}

    // ===== 冷启动检测 =====
    // 记录活跃用户（每次评价/交易时调用）
    function trackActiveUser(userId){
        var state=getDailyState();
        if(!state.activeUsers)state.activeUsers=[];
        if(state.activeUsers.indexOf(userId)<0)state.activeUsers.push(userId);
        saveDailyState(state);
    }
    // 判断是否有多个活跃用户（非单人环境）
    function hasMultipleActiveUsers(){
        var state=getDailyState();
        var active=state.activeUsers||[];
        return active.length>=2;
    }
    // 获取冷启动状态信息（供UI显示）
    function getColdStartInfo(){
        var state=getDailyState();
        var active=state.activeUsers||[];
        var isCold=active.length<2;
        return{isCold:isCold,activeCount:active.length,weightMultiplier:isCold?COLD_START_RATIO:1};
    }

    // ===== 每日重置逻辑（需求8） =====
    function checkDailyReset(){
        var today=new Date().toDateString();
        var state=getDailyState();
        if(state.date!==today){
            // 执行每日重置
            var ms=getMerchants();
            ms.forEach(function(m){
                m.yesterdayPop=m.popularity;
                m.dailyChange=0;
                // 差异化涨跌幅
                m.limit=m.verified?(getSystem().maxDailyChangeVerified||10):(getSystem().maxDailyChangeNormal||20);
            });
            saveMerchants(ms);
            // 重置每日状态
            saveDailyState({date:today,dailyEvalWeights:{},dailyTradeWeights:{},activeUsers:[]});
            // 风险基金注入：5%的手续费+广告收入（简化：每日注入50）
            var rf=getRiskFund();
            saveRiskFund(rf+50);
        }
    }

    // ===== 检查评价防刷（需求2.3） =====
    function canEval(userId,merchantId){
        var evals=getEvals();
        var today=new Date().toDateString();
        var now=Date.now();

        // 今日该商家评价次数
        var todayCount=evals.filter(function(e){
            return e.userId==userId && e.merchantId==merchantId && new Date(e.createdAt).toDateString()===today;
        }).length;

        if(todayCount>=MAX_DAILY_EVAL_PER_MERCHANT){
            return {ok:false,msg:'今日该商家评价已达'+MAX_DAILY_EVAL_PER_MERCHANT+'次上限'};
        }

        // 冷却检查（10秒）
        var lastEval=evals.filter(function(e){return e.userId==userId;}).sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)})[0];
        if(lastEval && (now-new Date(lastEval.createdAt).getTime())<EVAL_COOLDOWN_MS){
            var remain=Math.ceil((EVAL_COOLDOWN_MS-(now-new Date(lastEval.createdAt).getTime()))/1000);
            return {ok:false,msg:'评价冷却中，请'+remain+'秒后再试'};
        }

        return {ok:true,msg:''};
    }

    // ===== 计算评价对人气的影响（需求2.1+4.2） =====
    function calcEvalImpact(evalType,userLevel){
        var weight=EVAL_WEIGHTS[evalType];
        if(!weight)return 0;
        var levelCoeff=getUserLevelCoeff(userLevel);
        return weight.base*levelCoeff;
    }

    // ===== 计算交易权重（需求3） =====
    function calcTradeWeight(chipsAmount,leverage,direction){
        var levCoeff=getLeverageCoeff(leverage);
        var weight=chipsAmount*levCoeff;
        return direction==='long'?weight:-weight;
    }

    // ===== 计算持仓PnL（新手友好版） =====
    // 输入=保证金，盈亏 = 保证金 × 杠杆 × 涨跌幅，最多亏完保证金
    // pos.margin = 用户投入的保证金，pos.leverage = 杠杆倍数
    function calcPosPnL(pos,markPrice){
        var priceChange=(pos.direction==='long'?1:-1)*(markPrice-pos.openPrice)/pos.openPrice;
        var pnl=pos.margin*pos.leverage*priceChange;
        // 最多亏完保证金，不倒欠
        return Math.max(pnl,-pos.margin);
    }

    // ===== 计算当日涨跌幅（需求4.1+4.2 + 冷启动保护） =====
    function calcDailyChange(merchantId){
        var sys=getSystem();
        var state=getDailyState();
        var m=getMerchants().find(function(x){return x.id==merchantId});
        if(!m)return 0;

        // 净评价权重
        var evalW=state.dailyEvalWeights&&state.dailyEvalWeights[merchantId]?state.dailyEvalWeights[merchantId]:0;
        // 净交易权重
        var tradeW=state.dailyTradeWeights&&state.dailyTradeWeights[merchantId]?state.dailyTradeWeights[merchantId]:0;

        var totalNetWeight=evalW+tradeW;
        var systemCap=sys.systemTotalCap||100000;

        // 理论变动 = (总净权重/系统总盘上限) × 100%（无上限）
        var yesterdayPop=m.yesterdayPop||sys.initPopularity||50;
        var limit=m.verified?(sys.maxDailyChangeVerified||10):(sys.maxDailyChangeNormal||20);
        var limitRatio=limit/100;

        var rawChangePct=totalNetWeight/systemCap;

        // ===== 冷启动保护 =====
        // 如果今日只有1个活跃用户（单人环境），交易权重压到1%
        // 防止"自己买完就涨"的必盈Bug
        if(!hasMultipleActiveUsers()){
            rawChangePct=rawChangePct*COLD_START_RATIO;
        }

        // 涨跌限幅截断：不允许突破 ±limitRatio
        var changePct=Math.max(-limitRatio,Math.min(limitRatio,rawChangePct));

        return changePct;
    }

    // ===== 提交评价（新逻辑） =====
    function submitEvalFull(userId,merchantId,evalType){
        var check=canEval(userId,merchantId);
        if(!check.ok)return {success:false,msg:check.msg};

        var u=getUsers().find(function(x){return x.id==userId});
        var m=getMerchants().find(function(x){return x.id==merchantId});
        if(!u||!m)return {success:false,msg:'数据异常'};

        var userLevel=calcUserLevel(u.exp||0);
        var impact=calcEvalImpact(evalType,userLevel);
        var weight=EVAL_WEIGHTS[evalType];
        var expGain=weight?weight.exp:0;

        // 记录活跃用户
        trackActiveUser(userId);

        // 记录评价
        var evals=getEvals();
        evals.push({
            id:Date.now(),userId:userId,userName:u.nickname,merchantId:merchantId,
            type:evalType,impact:impact,weight:weight?weight.base:0,
            userLevel:userLevel,levelCoeff:getUserLevelCoeff(userLevel),
            createdAt:new Date().toISOString()
        });
        saveEvals(evals);

        // 用户获得经验值
        updateCurUser(function(usr){usr.exp=(usr.exp||0)+expGain;usr.level=calcUserLevel(usr.exp);});

        // 累加日评价权重
        var state=getDailyState();
        if(!state.dailyEvalWeights)state.dailyEvalWeights={};
        if(!state.dailyEvalWeights[merchantId])state.dailyEvalWeights[merchantId]=0;
        state.dailyEvalWeights[merchantId]+=impact;
        saveDailyState(state);

        // 重新计算人气
        recalcMerchantPop(merchantId);

        return {success:true,msg:'评价成功！',impact:impact,expGain:expGain};
    }

    // ===== 开仓交易（新手友好版：输入=保证金） =====
    // 用户输入多少就扣多少保证金，名义持仓 = 保证金 × 杠杆
    function openPosition(userId,merchantId,direction,leverage,marginMode,amount){
        var u=getUsers().find(function(x){return x.id==userId});
        var m=getMerchants().find(function(x){return x.id==merchantId});
        var sys=getSystem();
        if(!u||!m)return {success:false,msg:'数据异常'};

        var price=m.popularity;
        // 新逻辑：输入金额 = 保证金，直接扣
        var margin=amount;
        if(margin>u.chips)return {success:false,msg:'筹码不足！需要'+margin.toFixed(2)+'筹码'};

        // 名义持仓金额 = 保证金 × 杠杆
        var nominalAmt=margin*leverage;

        var us=getUsers();
        var userIdx=us.findIndex(function(x){return x.id==userId});
        if(userIdx<0)return {success:false,msg:'用户不存在'};

        // 扣手续费 1%（基于保证金）
        var fee=margin*(sys.feeRate||0.01);
        var totalCost=margin+fee;
        if(totalCost>us[userIdx].chips)return {success:false,msg:'筹码不足（含手续费'+fee.toFixed(2)+'）'};

        us[userIdx].chips-=totalCost;
        // 手续费50%入风险基金
        saveRiskFund(getRiskFund()+fee*(sys.riskFundRate||0.5));
        saveUsers(us);

        // 记录活跃用户
        trackActiveUser(userId);

        // 记录持仓：margin=用户投入的保证金，openAmount=名义持仓金额
        var positions=getPositions();
        positions.push({
            id:Date.now(),userId:userId,merchantId:merchantId,
            direction:direction,leverage:leverage,marginMode:marginMode,
            margin:margin,openPrice:price,quantity:nominalAmt,
            openAmount:nominalAmt,
            openTime:new Date().toISOString(),closed:false,closePrice:0,closeTime:'',pnl:0,
            chipsAmount:margin
        });
        savePositions(positions);

        // 交易权重影响涨跌（用名义持仓金额计算）
        var tradeW=calcTradeWeight(nominalAmt,leverage,direction);
        var state=getDailyState();
        if(!state.dailyTradeWeights)state.dailyTradeWeights={};
        if(!state.dailyTradeWeights[merchantId])state.dailyTradeWeights[merchantId]=0;
        state.dailyTradeWeights[merchantId]+=tradeW;
        saveDailyState(state);

        // 重新计算人气
        recalcMerchantPop(merchantId);

        return {success:true,msg:(direction==='long'?'开多':'开空')+'成功！杠杆'+leverage+'x，保证金'+margin.toFixed(2)+'，名义持仓'+nominalAmt.toFixed(2)+'，手续费'+fee.toFixed(2),margin:margin,fee:fee};
    }

    // ===== 重新计算商家人气（需求4.2核心公式） =====
    function recalcMerchantPop(merchantId){
        var sys=getSystem();
        var ms=getMerchants();
        var m=ms.find(function(x){return x.id==merchantId});
        if(!m)return;

        var yesterdayPop=m.yesterdayPop||(sys.initPopularity||50);
        var changePct=calcDailyChange(merchantId);
        var changeAmt=yesterdayPop*changePct;

        // 最终人气 = 昨日收盘 + 当日变动，最低0.1，无上限
        var newPop=yesterdayPop+changeAmt;
        newPop=Math.max(sys.minPopularity||0.1,newPop);

        // 日涨幅=(当前人气-昨日收盘人气)/昨日收盘人气×100
        m.popularity=parseFloat(newPop.toFixed(4));
        m.dailyChange=parseFloat((changePct*100).toFixed(2));
        saveMerchants(ms);
    }

    function toast(msg,dur){var el=document.getElementById('toast');if(!el)return;el.textContent=msg;el.classList.add('show');setTimeout(function(){el.classList.remove('show')},dur||2000)}
    function confetti(){var colors=['#F59E0B','#F6465D','#02C076','#3B82F6','#8B5CF6'];for(var i=0;i<50;i++){var d=document.createElement('div');d.className='confetti-dot';d.style.left=Math.random()*100+'%';d.style.backgroundColor=colors[Math.floor(Math.random()*colors.length)];d.style.animationDelay=Math.random()*0.5+'s';document.body.appendChild(d);setTimeout(function(el){el.remove()},4000,d)}}
    function fmtChange(v){return(v>=0?'+':'')+v.toFixed(2)+'%'}
    function changeClass(v){return v>=0?'c-up':'c-dn'}
    function fmtRate(r){return(r*100).toFixed(r<0.01?2:r<0.1?1:0)+'%'}
    function fmtLevel(lv){return'Lv.'+lv}

    // ===== 获取持仓开仓金额（兼容新旧数据） =====
    function getPosAmount(pos){return pos.openAmount||pos.quantity;}

    function calcLiqPriceIsolated(pos){
        var m=getMerchants().find(function(x){return x.id==pos.merchantId});
        var sys=getSystem();var minPop=sys.minPopularity||0.1;
        // 新手友好版：爆仓价 = 开仓价 × (1 ± 1/杠杆)
        if(pos.direction==='long'){
            // 多头：价格跌破 开仓价*(1-1/杠杆) 时爆仓
            var liq=pos.openPrice*(1-1/pos.leverage);
            return Math.max(minPop,liq);
        }else{
            // 空头：价格突破 开仓价*(1+1/杠杆) 时爆仓
            var liq=pos.openPrice*(1+1/pos.leverage);
            return liq;
        }
    }

    // 全仓爆仓价：新手友好版简化
    // 统一用 开仓价×(1±1/杠杆) 作为爆仓价，不再区分全仓逐仓
    function calcLiqPriceCross(pos){
        return calcLiqPriceIsolated(pos);
    }

    function calcLiqPrice(pos){
        if(pos.marginMode==='isolated')return calcLiqPriceIsolated(pos);
        return calcLiqPriceCross(pos);
    }

    function calcPreviewLiqPrice(price,amount,leverage,marginMode,direction){
        var sys=getSystem();var minPop=sys.minPopularity||0.1;
        // 新手友好版：爆仓价 = 开仓价 × (1 ± 1/杠杆)
        var liqLong=Math.max(minPop,price*(1-1/leverage));
        var liqShort=price*(1+1/leverage);
        return{long:liqLong,short:liqShort};
    }

    function checkLiquidation(){
        var u=getCurUser();if(!u)return;
        var positions=getPositions().filter(function(p){return p.userId==u.id&&!p.closed});
        if(!positions.length)return[];
        var liquidated=[];

        // 新手友好版：统一用爆仓价判断（不再区分逐仓/全仓）
        positions.forEach(function(p){
            var m=getMerchants().find(function(x){return x.id==p.merchantId});if(!m)return;
            var liqPrice=calcLiqPrice(p);
            var isHit=false;
            if(p.direction==='long'&&m.popularity<=liqPrice)isHit=true;
            if(p.direction==='short'&&m.popularity>=liqPrice)isHit=true;
            if(isHit)liquidated.push(p);
        });

        if(liquidated.length){
            var allPos=getPositions();
            liquidated.forEach(function(p){
                var idx=allPos.findIndex(function(x){return x.id===p.id});if(idx<0)return;
                var pos=allPos[idx];var m=getMerchants().find(function(x){return x.id==pos.merchantId});var markPrice=m?m.popularity:pos.openPrice;
                pos.closed=true;pos.closePrice=markPrice;pos.closeTime=new Date().toISOString();
                // 新手友好版PnL：最多亏完保证金
                var pnl=calcPosPnL(pos,markPrice);
                pos.pnl=pnl;
                // 返还：保证金 + PnL（PnL >= -margin，所以 returnAmt >= 0）
                var returnAmt=pos.margin+pnl;
                updateCurUser(function(usr){usr.chips+=returnAmt;});
            });
            savePositions(allPos);toast('⚠ 爆仓！'+liquidated.length+'个仓位被强制平仓');
            return liquidated;
        }
        return[];
    }

    // ===== K线生成 - 固定粒度补全版 =====
    function generateKlineData(m,period){
        var history=getKlHistory();
        var mid=m.id;
        if(!history[mid])history[mid]={ticks:[],daily:[]};
        saveKlHistory(history);

        if(period==='intraday'){
            return _genIntradayKline(m,history[mid]);
        }else{
            return _genDailyPlusKline(m,period,history[mid]);
        }
    }

    // 分时K线：固定1分钟粒度，24小时完整框架
    function _genIntradayKline(m,hist){
        var ticks=hist.ticks||[];
        var now=new Date();
        var curPop=m.popularity;

        // 1. 从tick数据按分钟聚合（只用最近24h内的tick）
        var tickMap={};
        var cutoff=now.getTime()-24*3600000;
        ticks.forEach(function(t){
            var d=new Date(t.time);
            if(d.getTime()<cutoff)return;
            var key=d.getHours().toString().padStart(2,'0')+':'+d.getMinutes().toString().padStart(2,'0');
            if(!tickMap[key])tickMap[key]={open:t.price,close:t.price,high:t.price,low:t.price};
            else{
                tickMap[key].close=t.price;
                tickMap[key].high=Math.max(tickMap[key].high,t.price);
                tickMap[key].low=Math.min(tickMap[key].low,t.price);
            }
        });

        // 2. 生成24小时完整分钟轴（从00:00到当前分钟）
        var data=[];
        var curH=now.getHours(),curM=now.getMinutes();
        var lastVal=m.yesterdayPop||m.popularity||50;

        for(var h=0;h<=curH;h++){
            var maxMi=(h===curH)?curM:59;
            for(var mi=0;mi<=maxMi;mi++){
                var key=h.toString().padStart(2,'0')+':'+mi.toString().padStart(2,'0');
                if(tickMap[key]){
                    var td=tickMap[key];
                    var open=lastVal;
                    var close=td.close;
                    var high=Math.max(open,td.high);
                    var low=Math.min(open,Math.max(0.1,td.low));
                    data.push({date:key,open:_f4(open),close:_f4(close),high:_f4(high),low:_f4(Math.max(0.1,low)),value:_f4(close)});
                    lastVal=close;
                }else{
                    var v=lastVal;
                    data.push({date:key,open:_f4(v),close:_f4(v),high:_f4(v),low:_f4(v),value:_f4(v)});
                }
            }
        }

        // 3. 更新当前分钟为实时人气
        if(data.length>0){
            var last=data[data.length-1];
            last.close=curPop;last.value=curPop;
            last.high=Math.max(last.high,curPop);
            last.low=Math.min(last.low,curPop);
        }

        return data;
    }

    // 日K/周K/月K：固定粒度补全
    function _genDailyPlusKline(m,period,hist){
        var daily=hist.daily||[];
        var now=new Date();
        var curPop=m.popularity;

        // 1. 从daily历史构建日期映射
        var dailyMap={};
        daily.forEach(function(d){dailyMap[d.date]=d;});

        // 2. 确定天数范围
        var days=period==='monthly'?365:period==='weekly'?84:30;

        // 3. 生成连续日期K线
        var data=[];
        var lastVal=m.yesterdayPop||m.popularity||50;
        var todayStr=now.getFullYear()+'-'+(now.getMonth()+1).toString().padStart(2,'0')+'-'+now.getDate().toString().padStart(2,'0');

        for(var i=days;i>=1;i--){
            var d=new Date(now.getTime()-i*86400000);
            var dateStr=d.getFullYear()+'-'+(d.getMonth()+1).toString().padStart(2,'0')+'-'+d.getDate().toString().padStart(2,'0');
            if(dailyMap[dateStr]){
                var dd=dailyMap[dateStr];
                var open=lastVal;
                var close=dd.close;
                var high=Math.max(open,dd.high);
                var low=Math.min(open,Math.max(0.1,dd.low));
                data.push({date:dateStr,open:_f4(open),close:_f4(close),high:_f4(high),low:_f4(Math.max(0.1,low)),value:_f4(close)});
                lastVal=close;
            }else{
                var v=lastVal;
                data.push({date:dateStr,open:_f4(v),close:_f4(v),high:_f4(v),low:_f4(v),value:_f4(v)});
            }
        }

        // 4. 添加/更新今天的K线
        var todayEntry=data.length>0?data.find(function(x){return x.date===todayStr}):null;
        if(todayEntry){
            todayEntry.close=curPop;todayEntry.value=curPop;
            todayEntry.high=Math.max(todayEntry.high,curPop);
            todayEntry.low=Math.min(todayEntry.low,curPop);
        }else{
            var open=lastVal;
            data.push({date:todayStr,open:_f4(open),close:_f4(curPop),high:_f4(Math.max(open,curPop)),low:_f4(Math.min(open,curPop)),value:_f4(curPop)});
        }

        // 5. 按周期聚合
        if(period==='weekly')return _aggWeekly(data);
        if(period==='monthly')return _aggMonthly(data);
        return data;
    }

    // 按自然周聚合（周一至周日）
    function _aggWeekly(dailyData){
        var weekMap={};var weekOrder=[];
        dailyData.forEach(function(d){
            var dt=new Date(d.date+'T00:00:00');
            var dow=dt.getDay();
            var diff=dow===0?6:dow-1;
            var monday=new Date(dt.getTime()-diff*86400000);
            var weekKey=monday.getFullYear()+'-'+(monday.getMonth()+1).toString().padStart(2,'0')+'-'+monday.getDate().toString().padStart(2,'0');
            if(!weekMap[weekKey]){
                weekMap[weekKey]={open:d.open,close:d.close,high:d.high,low:d.low};
                weekOrder.push(weekKey);
            }else{
                weekMap[weekKey].close=d.close;
                weekMap[weekKey].high=Math.max(weekMap[weekKey].high,d.high);
                weekMap[weekKey].low=Math.min(weekMap[weekKey].low,d.low);
            }
        });
        var result=[];
        weekOrder.forEach(function(k){
            var w=weekMap[k];
            result.push({date:k,open:_f4(w.open),close:_f4(w.close),high:_f4(w.high),low:_f4(Math.max(0.1,w.low)),value:_f4(w.close)});
        });
        return result;
    }

    // 按自然月聚合
    function _aggMonthly(dailyData){
        var monthMap={};var monthOrder=[];
        dailyData.forEach(function(d){
            var monthKey=d.date.substring(0,7);
            if(!monthMap[monthKey]){
                monthMap[monthKey]={open:d.open,close:d.close,high:d.high,low:d.low};
                monthOrder.push(monthKey);
            }else{
                monthMap[monthKey].close=d.close;
                monthMap[monthKey].high=Math.max(monthMap[monthKey].high,d.high);
                monthMap[monthKey].low=Math.min(monthMap[monthKey].low,d.low);
            }
        });
        var result=[];
        monthOrder.forEach(function(k){
            var w=monthMap[k];
            result.push({date:k,open:_f4(w.open),close:_f4(w.close),high:_f4(w.high),low:_f4(Math.max(0.1,w.low)),value:_f4(w.close)});
        });
        return result;
    }

    // 格式化4位小数
    function _f4(v){return parseFloat(v.toFixed(4));}

    // ===== 更新K线缓存（实时人气变动时调用） =====
    function updateKlineCache(klineDataCache,mid,newPop){
        // 记录tick到历史
        var history=getKlHistory();
        if(!history[mid])history[mid]={ticks:[],daily:[]};
        history[mid].ticks.push({time:new Date().toISOString(),price:newPop});
        // 只保留最近24小时的tick（分时K线需要24h数据）
        var cutoff=Date.now()-24*3600000;
        history[mid].ticks=history[mid].ticks.filter(function(t){return new Date(t.time).getTime()>cutoff;});
        saveKlHistory(history);

        // 更新内存缓存
        if(!klineDataCache[mid])klineDataCache[mid]={};
        var cache=klineDataCache[mid];
        if(cache['intraday']){
            var d=cache['intraday'];var now=new Date();
            var h=now.getHours().toString().padStart(2,'0'),mi=now.getMinutes().toString().padStart(2,'0');
            var timeStr=h+':'+mi;
            var last=d[d.length-1];if(last&&last.date===timeStr){last.value=newPop;last.close=newPop;last.high=Math.max(last.high,newPop);last.low=Math.min(last.low,newPop);}else if(last){d.push({date:timeStr,open:last.close,close:newPop,high:Math.max(last.close,newPop),low:Math.min(last.close,newPop),value:newPop});if(d.length>1440)d.shift();}
        }
    }

    // ===== 保存日K快照 =====
    function saveDailyKline(mid){
        var history=getKlHistory();
        if(!history[mid])history[mid]={ticks:[],daily:[]};
        var m=getMerchants().find(function(x){return x.id==mid});
        if(!m)return;

        var today=new Date();
        var todayStr=today.getFullYear()+'-'+(today.getMonth()+1).toString().padStart(2,'0')+'-'+today.getDate().toString().padStart(2,'0');

        var existing=history[mid].daily.findIndex(function(d){return d.date===todayStr;});
        if(existing>=0){
            history[mid].daily[existing].close=m.popularity;
            history[mid].daily[existing].high=Math.max(history[mid].daily[existing].high,m.popularity);
            history[mid].daily[existing].low=Math.min(history[mid].daily[existing].low,m.popularity);
        }else{
            var openPrice=m.yesterdayPop||m.popularity;
            history[mid].daily.push({date:todayStr,open:openPrice,close:m.popularity,high:Math.max(openPrice,m.popularity),low:Math.min(openPrice,m.popularity)});
        }
        // 只保留最近365天
        if(history[mid].daily.length>365)history[mid].daily=history[mid].daily.slice(-365);
        saveKlHistory(history);
    }

    // ===== 拉新系统 =====
    function useInviteCode(inviteCode){
        var u=getCurUser();if(!u)return {success:false,msg:'未登录'};
        if(u.invitedBy)return {success:false,msg:'已有邀请人'};
        if(!inviteCode)return {success:false,msg:'请输入邀请码'};

        // 先从invites表查，查不到则从用户列表查
        var invites=get(K.INVITE)||[];
        var inviter=invites.find(function(x){return x.code===inviteCode});
        var inviterUser=null;
        if(inviter){
            inviterUser=getUsers().find(function(x){return x.id===inviter.userId});
        }else{
            // 从用户列表直接查邀请码
            inviterUser=getUsers().find(function(x){return x.inviteCode===inviteCode});
        }
        if(!inviterUser)return {success:false,msg:'邀请码无效'};
        if(inviterUser.id===u.id)return {success:false,msg:'不能使用自己的邀请码'};

        updateCurUser(function(usr){usr.invitedBy=inviterUser.id;});
        // 邀请人奖励
        var us=getUsers();var idx=us.findIndex(function(x){return x.id===inviterUser.id});
        if(idx>=0){
            us[idx].chips+=500;us[idx].inviteCount=(us[idx].inviteCount||0)+1;
            us[idx].exp=(us[idx].exp||0)+50;
            us[idx].level=calcUserLevel(us[idx].exp);
            saveUsers(us);
        }
        // 被邀请人奖励
        updateCurUser(function(usr){usr.chips+=500;usr.exp=(usr.exp||0)+50;usr.level=calcUserLevel(usr.exp);});

        return {success:true,msg:'邀请成功！双方各获得500筹码+50经验'};
    }

    return {
        K:K,TYPE_NAMES:TYPE_NAMES,INIT_MARGIN_RATE:INIT_MARGIN_RATE,MAINT_RATIO:MAINT_RATIO,
        LEVERAGE_COEFF:LEVERAGE_COEFF,EVAL_WEIGHTS:EVAL_WEIGHTS,USER_LEVEL_COEFF:USER_LEVEL_COEFF,
        CONTRACT_UNIT:CONTRACT_UNIT,COIN_PRICE:COIN_PRICE,
        USER_LEVEL_EXP:USER_LEVEL_EXP,MAX_DAILY_EVAL_PER_MERCHANT:MAX_DAILY_EVAL_PER_MERCHANT,EVAL_COOLDOWN_MS:EVAL_COOLDOWN_MS,
        getMaintRate:getMaintRate,getLeverageCoeff:getLeverageCoeff,getUserLevelCoeff:getUserLevelCoeff,
        getPosAmount:getPosAmount,calcUserLevel:calcUserLevel,
        get:get,set:set,initDB:initDB,
        getMerchants:getMerchants,saveMerchants:saveMerchants,
        getSystem:getSystem,saveSystem:saveSystem,
        getUsers:getUsers,saveUsers:saveUsers,
        getCurUser:getCurUser,updateCurUser:updateCurUser,updateMerchant:updateMerchant,
        getEvals:getEvals,saveEvals:saveEvals,
        getPositions:getPositions,savePositions:savePositions,
        getCoupons:getCoupons,saveCoupons:saveCoupons,
        getVerifyHistory:getVerifyHistory,saveVerifyHistory:saveVerifyHistory,
        getRiskFund:getRiskFund,saveRiskFund:saveRiskFund,
        getDailyState:getDailyState,saveDailyState:saveDailyState,
        getKlHistory:getKlHistory,saveKlHistory:saveKlHistory,
        resetDailyAd:resetDailyAd,checkDailyReset:checkDailyReset,
        canEval:canEval,calcEvalImpact:calcEvalImpact,calcTradeWeight:calcTradeWeight,calcPosPnL:calcPosPnL,
        calcDailyChange:calcDailyChange,recalcMerchantPop:recalcMerchantPop,
        hasMultipleActiveUsers:hasMultipleActiveUsers,getColdStartInfo:getColdStartInfo,trackActiveUser:trackActiveUser,
        submitEvalFull:submitEvalFull,openPosition:openPosition,
        useInviteCode:useInviteCode,
        toast:toast,confetti:confetti,fmtChange:fmtChange,changeClass:changeClass,fmtRate:fmtRate,fmtLevel:fmtLevel,
        calcLiqPriceIsolated:calcLiqPriceIsolated,calcLiqPriceCross:calcLiqPriceCross,
        calcLiqPrice:calcLiqPrice,calcPreviewLiqPrice:calcPreviewLiqPrice,
        checkLiquidation:checkLiquidation,
        generateKlineData:generateKlineData,updateKlineCache:updateKlineCache,saveDailyKline:saveDailyKline
    };
})();
