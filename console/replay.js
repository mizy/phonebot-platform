/* PhoneBot run format, timeline, and v0.2 G1 acceptance checks. */
(function (root) {
  "use strict";
  const SCENARIOS = {
    "SIM-01": "直行 1 米", "SIM-02": "原地转向", "SIM-03": "障碍停车",
    "SIM-04": "断联停车", "SIM-05": "坡面", "SIM-06": "急停与坏帧"
  };
  const RECORD = "phonebot.run/v1", MAX_FRAMES = 20000, MAX_BYTES = 8 * 1024 * 1024;
  const EPS = 1e-8;
  const angle = x => Math.atan2(Math.sin(x), Math.cos(x));
  function validate(r) {
    const bad = message => { throw new Error(message); };
    const num = Number.isFinite;
    const short = (s, n) => typeof s === "string" && s.trim().length > 0 && s.length <= n;
    if (!r || r.schema !== RECORD) bad("不是 PhoneBot v1 回放记录。");
    if (!short(r.id, 100) || !short(r.title, 100) || !Object.hasOwn(SCENARIOS, r.scenario)
        || !["demo", "webots"].includes(r.source) || !short(r.profile, 70)) bad("缺少记录编号、场景或来源。");
    if (!Array.isArray(r.frames) || r.frames.length < 2 || r.frames.length > MAX_FRAMES) bad("轨迹帧应在 2 至 20,000 帧之间。");
    if (!Array.isArray(r.events) || r.events.length > 500) bad("事件应是一个不超过 500 条的列表。");
    const cfg = r.config;
    if (cfg != null && (typeof cfg !== "object" || Array.isArray(cfg))) bad("config 必须是对象。");
    if (r.turnRad != null && !num(r.turnRad)) bad("turnRad 必须是弧度数字。");
    const c = cfg || {};
    const frames = r.frames.map((f, i) => {
      if (!f || !["t", "x", "y", "yaw", "v", "w"].every(k => num(f[k]))
          || Math.max(Math.abs(f.x), Math.abs(f.y)) > 10000 || f.t < 0 || f.t > 7200)
        bad("第 " + (i+1) + " 帧缺少时间、位姿或速度。");
      if ((!i && f.t !== 0) || (i && f.t <= r.frames[i-1].t)) bad("第一帧时间应为 0，其余必须递增。");
      const {t,x,y,yaw,v,w} = f, row = {t,x,y,yaw:angle(yaw),v,w};
      for (const k of ["enabled","contact","tip"]) {
        if (f[k] != null && typeof f[k] !== "boolean") bad(k + " 必须为布尔值。");
        if (f[k] != null) row[k] = f[k];
      }
      if (f.gap != null) {
        if (!num(f.gap) || f.gap < 0) bad("gap 必须是非负的米数。");
        row.gap = f.gap;
      }
      return row;
    });
    const end = frames.at(-1).t;
    const events = r.events.map((e, i) => {
      if (!e || !num(e.t) || e.t < 0 || e.t > end || (i && e.t < r.events[i-1].t)
          || !short(e.type, 60) || !short(e.label, 100)) bad("事件时间、名称或顺序不合法。");
      return {t:e.t,type:e.type,label:e.label};
    });
    return {schema:RECORD,id:r.id,title:r.title,scenario:r.scenario,source:r.source,profile:r.profile,
      config:{webotsVersion:short(c.webotsVersion,60)?c.webotsVersion:"", revision:short(c.revision,100)?c.revision:"",
        stepMs:num(c.stepMs)&&c.stepMs>0&&c.stepMs<=1000?c.stepMs:null, seed:Number.isSafeInteger(c.seed)?c.seed:null},
      turnRad:num(r.turnRad)?r.turnRad:null, frames, events};
  }
  function segment(frames,t) {
    let lo=0,hi=frames.length-1;
    while (hi-lo>1) { const m=(hi+lo)>>1; if (frames[m].t<=t) lo=m; else hi=m; }
    return [frames[lo],frames[hi]];
  }
  function at(r,t) {
    const [a,b]=segment(r.frames,t);
    const f=Math.max(0,Math.min(1,(t-a.t)/(b.t-a.t)));
    return { t:Math.max(a.t,Math.min(b.t,t)), x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,
      yaw:angle(a.yaw+angle(b.yaw-a.yaw)*f),v:a.v+(b.v-a.v)*f,w:a.w+(b.w-a.w)*f,
      gap:a.gap==null||b.gap==null?null:a.gap+(b.gap-a.gap)*f };
  }
  const quiet = p => Math.abs(p.v)<=.02+EPS && Math.abs(p.w)<=.05+EPS;
  function stopAfter(r,t) {
    const f=r.frames, end=f.at(-1);
    if (!quiet(end)) return null;
    let i=f.length-1;
    while (i>0 && f[i-1].t>=t-EPS && quiet(f[i-1])) i--;
    return f[i].t>=t-EPS && end.t-f[i].t>=.25-EPS ? f[i] : null;
  }
  function arc(r,t0,t1) {
    if (t1<t0) return null;
    let prev=at(r,t0),len=0;
    for (const p of [...r.frames.filter(f=>f.t>t0 && f.t<t1),at(r,t1)]) {
      len+=Math.hypot(p.x-prev.x,p.y-prev.y); prev=p;
    }
    return len;
  }
  function evaluate(r) {
    const m=[], f=r.frames, start=f[0], end=f.at(-1);
    const event = type => r.events.find(e=>e.type===type);
    const cmd=event("stationary_command");
    const test=(label,value,limit,unit,cmp="max") => m.push({label,value,limit,unit,cmp,ok:value==null?null:(cmp==="max"?value<=limit+EPS:value>=limit-EPS)});
    const evidence=(label,ok)=>m.push({label,value:ok==null?null:(ok?"符合":"不符合"),limit:null,unit:"",ok});
    const complete = k => f.every(p=>p[k]!=null);
    const motionStarted=f.some(p=>!quiet(p));
    const nominal = r.profile==="nominal";
    const metadata=!!(r.config.revision&&r.config.webotsVersion&&r.config.stepMs!=null&&r.config.seed!=null);
    const gaps=f.slice(1).every((p,i)=> p.t-f[i].t<=r.config.stepMs*.001+1e-6);
    if (r.scenario==="SIM-01" || r.scenario==="SIM-02") {
      const parked=cmd && motionStarted ? stopAfter(r,cmd.t) : null;
      const s=Math.sin(start.yaw),c=Math.cos(start.yaw),dx=end.x-start.x,dy=end.y-start.y;
      if(r.scenario==="SIM-01") {
        test("直行距离误差",parked?Math.abs(dx*c+dy*s-1)*1000:null,50,"mm");
        test("最大横偏",parked?Math.max(...f.map(p=>Math.abs((p.y-start.y)*c-(p.x-start.x)*s)))*1000:null,30,"mm");
        test("最终航向误差",parked?Math.abs(angle(end.yaw-start.yaw))*180/Math.PI:null,5,"°");
      } else {
        test("转向误差",parked && Math.abs(Math.abs(r.turnRad||0)-Math.PI/2)<1e-6?Math.abs(angle(end.yaw-start.yaw-r.turnRad))*180/Math.PI:null,5,"°");
        test("最大中心漂移",parked?Math.max(...f.map(p=>Math.hypot(p.x-start.x,p.y-start.y)))*1000:null,30,"mm");
      }
    } else if (r.scenario==="SIM-03") {
      const trigger=event("obstacle_trigger");
      const p=trigger?at(r,trigger.t):null;
      const parked=trigger?stopAfter(r,trigger.t):null;
      evidence("模拟速度与触发距离",p && p.gap!=null?Math.abs(p.v-.20)<=.02+EPS&&Math.abs(p.gap-.25)<=.025+EPS:null);
      evidence("全程无接触",f.some(p=>p.contact===true)?false:complete("contact")?true:null);
      test("停稳最小余隙",parked && complete("gap")?Math.min(...f.filter(p=>p.t>=parked.t).map(p=>p.gap))*1000:null,100,"mm","min");
    } else if (r.scenario==="SIM-04") {
      const beat=event("last_heartbeat"), re=event("reconnected");
      const active=beat?f.filter(p=>p.t>=beat.t-EPS):[];
      const d=active.find(p=>p.enabled===false);
      const parked=d?stopAfter(r,d.t):null;
      const reconnect=re?f.filter(p=>p.t>=re.t-EPS):[];
      const enoughReconnect=re&&end.t-re.t>=.5-EPS;
      const reMotion=reconnect.some(p=>p.enabled===true||!quiet(p));
      const reTravel=re&&enoughReconnect?arc(r,re.t,end.t):0;
      evidence("最后心跳时速度",beat?Math.abs(at(r,beat.t).v-.25)<=.02+EPS:null);
      const before=beat?f.filter(p=>p.t<beat.t).at(-1):null;
      evidence("断联发生于驱动已使能的状态",before?.enabled ?? null);
      evidence("撤销后没有再次使能",d?f.slice(f.indexOf(d)).some(p=>p.enabled===true)?false:complete("enabled")?true:null:null);
      test("撤销驱动耗时",beat && d?(d.t-beat.t)*1000:beat&&complete("enabled")&&end.t-beat.t>.25?Infinity:null,250,"ms");
      test("断联后停车路程",parked?arc(r,beat.t,parked.t)*1000:null,150,"mm");
      evidence("全程无接触",f.some(p=>p.contact===true)?false:complete("contact")?true:null);
      evidence("重连不续跑",re && reMotion?false:re && enoughReconnect && parked && re.t>=parked.t && reconnect.every(p=>p.enabled===false)
        ?reTravel<=.002+EPS:null);
    }
    if (!m.length) return {status:"manual",label:"人工审核",items:[],note:"坡面和急停暂不自动签字，请按验收表核对日志。"};
    if (r.scenario==="SIM-01"||r.scenario==="SIM-02") {
      if (!nominal) return {status:"manual",label:"扩展工况",items:m,note:"该精度门槛只适用于名义工况。"};
    }
    if (!metadata||![8,16].includes(r.config.stepMs)||!gaps)
      return {status:"unknown",label:"记录不完整",items:m,note:"缺少版本、步长或种子，或相邻帧跨过了完整采样间隔。"};
    if (m.some(x=>x.ok===false)) return {status:"fail",label:"单次未通过",items:m,note:"只判这一条试验，不代表完整 G1。"};
    if (m.some(x=>x.ok===null)) return {status:"unknown",label:"待验证",items:m,note:"缺少必要事件、采样或停稳窗口。"};
    return {status:"pass",label:"单次通过",items:m,note:"仍需完成场景矩阵和步长复核。"};
  }
  function demos() {
    const make=(id,title,scenario,duration,move,events,extra={})=>validate({schema:RECORD,id,title,scenario,
      source:"demo",profile:"nominal",config:{webotsVersion:"非 Webots",revision:"demo.v1",stepMs:16,seed:11},
      frames:Array.from({length:duration+1},(_,i)=>({t:i*.016,...move(i*.016)})),events,...extra});
    const straight = make("demo-straight","直行 · 名义工况","SIM-01",365,t=>{
      const p=Math.min(t/5,1);return {x:1.01*p,y:.012*Math.sin(p*3),yaw:.024*p,v:t<5?.202:0,w:t<5?.004:0,contact:false};
    },[{t:0,type:"start",label:"起点"},{t:5,type:"stationary_command",label:"发出停车指令"}]);
    function link(id,title,disable,stop,travel) {
      return make(id,title,"SIM-04",290,t=>{
        const u=Math.min(t/1.6,1),d=Math.max(0,Math.min(1,(t-1.6)/(stop-1.6)));
        return {x:.40*u+travel*d,y:.06*u+.012*d,yaw:.14*u,v:t<1.6?.25:t<stop?.25*(1-d):0,w:t<1.6?.08:0,enabled:t<disable,contact:false};
      },[{t:0,type:"start",label:"起点"},{t:1.6,type:"last_heartbeat",label:"最后合法心跳"},{t:disable,type:"drive_disabled",label:"撤销驱动"},{t:3.2,type:"reconnected",label:"连接恢复"}]);
    }
    return [link("demo-link","断联停车 · 看门狗",1.824,2.38,.124),
      straight, link("demo-fail","断联停车 · 超时对照",1.92,2.54,.192)];
  }
  const api={SCENARIOS,RECORD,MAX_FRAMES,MAX_BYTES,validate,at,evaluate,demos};
  if (typeof module!=="undefined" && module.exports) module.exports=api;
  else root.PhoneBotReplay=api;
})(globalThis);
