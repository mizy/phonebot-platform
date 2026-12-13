(() => {
"use strict";
const $=id=>document.getElementById(id), front=$("input-video"), world=$("world-video"), bar=$("camera-seek");
const actions={forward:"前进",reverse:"后退（仅空场）",left:"左转",right:"右转",stop:"停车"};
let list=[], record=null, ticket=0;
const message=(s,err=false)=>{const n=$("camera-notice");n.hidden=!s;n.textContent=s;n.classList.toggle("error",err);};
const number=(x,f=2)=>Number.isFinite(x)?x.toFixed(f):"—";
const metric=(name,value)=>{const l=document.createElement("li"), v=document.createElement("strong");l.append(name,v);v.textContent=value;return l;};
const homeReasons={camera_stale:"视频超时 · 已锁停",obstacle_near:"近处有障碍 · 已锁停",invalid_tool:"无效工具 · 已锁停",arrived:"到达目标 · 停稳",timeout:"超出时限"};
const homeGoals={sofa:"沙发",table:"餐桌"};
const isHome=r=>r?.scenario==="SIM-HOME";
const planPoint=(x,y)=>[250+x*99,205-y*97];
let tracePoints=[];
function planPath(points){
  return points.map(([x,y],i)=>(i?"L":"M")+x.toFixed(1)+","+y.toFixed(1)).join(" ");
}
function showHome(r){
  $("home-live").hidden=!isHome(r);
  if(!isHome(r))return;
  const ns="http://www.w3.org/2000/svg";
  const rect=(name,x,y,l,w)=>{
    const box=document.createElementNS(ns,"rect"),[px,py]=planPoint(x-l,y+w);
    for(const [k,v] of Object.entries({x:px,y:py,width:2*l*99,height:2*w*97,rx:3,
      fill:name==="package"?"#b9844a":name.includes("sofa")?"#8daf9c":name.includes("wall")||name==="divider"?"#a4a595":"#d1bd9f"}))box.setAttribute(k,v);
    return box;
  };
  const furniture=r.furniture.map(f=>rect(...f));
  if(r.profile==="home-obstacle")furniture.push(rect("package",-.03,0,.13,.17));
  $("home-furniture").replaceChildren(...furniture);
  tracePoints=r.frames.map(f=>planPoint(f.x,f.y));
  $("home-map-route").setAttribute("d",planPath([tracePoints[0],...r.route.map(([x,y])=>planPoint(x,y))]));
  const [gx,gy]=planPoint(...r.route.at(-1));
  $("home-map-goal").setAttribute("cx",gx); $("home-map-goal").setAttribute("cy",gy);
}
function refresh(t=world.currentTime) {
  if(!record)return;
  let lo=0,hi=record.frames.length-1;
  while(lo<hi){const m=Math.ceil((lo+hi)/2);if(record.frames[m].t>t)hi=m-1;else lo=m;}
  const f=record.frames[lo];bar.value=t;
  $("clock-text").textContent=number(t)+" s";
  $("action-text").textContent=actions[f.action]||"—";
  $("camera-velocity").textContent=number(f.v)+" m/s";
  if(isHome(record)){
    $("home-request").textContent=(actions[f.proposed]||"—")+" · "+number(f.confidence*100,0)+"%";
    $("home-executed").textContent=actions[f.action]||"—";
    $("home-reflex").textContent=homeReasons[f.reason] || (f.action==="stop" && record.result.terminal==="arrived" &&
      record.events.some(e=>e.type==="arrived"&&e.t<=t) ? homeReasons.arrived : "监测中");
    $("home-route-label").textContent="目的地："+homeGoals[record.goal]+" · 路点 "+(f.wp+1)+" / "+record.route.length+"。模型分数不是安全置信度。";
    const [cx,cy]=tracePoints[lo];
    $("home-map-car").setAttribute("cx",cx);$("home-map-car").setAttribute("cy",cy);
    $("home-map-track").setAttribute("d",planPath(tracePoints.slice(0,lo+1).filter((_,i)=>i%4===0||i===lo)));
  }
}
function seek(t) {
  if(!record)return;
  t=Math.max(0,Math.min(Number(bar.max),t));
  if(Number.isFinite(front.duration))front.currentTime=t;
  if(Number.isFinite(world.duration))world.currentTime=t;
  refresh(t);
}
async function select(id){
  const i=++ticket;
  front.pause();world.pause();record=null;
  $("home-live").hidden=true;
  $("camera-play").disabled=bar.disabled=true;
  message("读取本机仿真记录…");
  try{
    const root="/camera-runs/"+encodeURIComponent(id)+"/";
    const resp=await fetch(root+"record.json");
    if(!resp.ok)throw Error("记录无法读取。");
    const r=await resp.json();
    if(i!==ticket)return;
    if(r.schema!=="phonebot.run/v1"||r.source!=="mujoco"||!Array.isArray(r.frames)||r.frames.length<2)
      throw Error("没有有效的 3D 仿真记录。");
    record=r;
    const result=r.result||{};
    showHome(r);
    const wide = r.camera_model?.profile==="ultrawide-approximation";
    $("camera-loop").classList.toggle("camera-wide",wide);
    $("camera-lens").textContent=wide?"超广角估算 · "+number(r.camera_model.horizontal_fov_deg,0)+"°":"车载画面";
    const name=list.find(x=>x.id===id)?.title||r.title;
    $("camera-title").textContent=name+" · "+(result.pass_case?"单次通过":"单次未通过");
    $("camera-meta").textContent=result.engine+" / "+result.step_ms+" ms 记录步长 · "+(isHome(r)?"家居沙盒 · 带误差的模拟定位 + 模拟近距传感器":r.profile==="primitives"?"脚本动作台架，不是 AI 驾驶试验":"仅从车载 RGB 选择动作");
    const items=[metric("无碰撞/无翻倒",(result.colliding_frames||result.tipped_frames)?"否":"是"),
                 metric("持续停稳",result.sustained_stop?"是":"否")];
    if(isHome(r)){
      items.push(metric("目标",homeGoals[r.goal]),
        metric("结束原因",homeReasons[result.terminal]||result.terminal),
        result.terminal==="arrived"?metric("停稳距目标",number(result.goal_gap_m*100,1)+" cm"):
          metric("拦停后移动",number(result.post_stop_travel_m*100,1)+" cm"));
      if(result.stop_delay_ms!==null)items.push(metric("掉帧到停车指令",number(result.stop_delay_ms,0)+" ms"));
    } else if(r.profile==="primitives"){
      items.push(metric("前进行程",number(result.forward_travel_m*100,1)+" cm"),metric("后退行程",number(-result.reverse_travel_m*100,1)+" cm"),
                 metric("左转",number(result.left_angle_deg,1)+"°"),metric("右转",number(result.right_angle_deg,1)+"°"));
    } else {
      items.push(metric("前进距离",number(result.travel_x_m)+" m"),metric("路线横偏峰值",number(result.max_lateral_error_m*100,1)+" cm"));
      if(r.profile==="video-loss")
        items.push(metric("视频中断至撤销驱动",number(result.disable_after_drop_ms,0)+" ms"),metric("视频中断后路程",number(result.after_video_loss_travel_m*100,1)+" cm"));
      else items.push(metric("停稳余隙",number(result.stop_clearance_m)+" m"));
    }
    $("camera-metrics").replaceChildren(...items);
    $("camera-events").replaceChildren(...r.events.filter(x=>x.type!=="tool").map(x=>{
      const b=document.createElement("button");
      b.type="button";b.className="event-row";b.textContent=number(x.t)+" s · "+x.label;
      b.onclick=()=>{world.pause();front.pause();seek(x.t);};
      return b;
    }));
    front.src=root+"camera.mp4";world.src=root+"overview.mp4";
    front.playbackRate=world.playbackRate=Number($("camera-speed").value);
    bar.max=String(r.frames.at(-1).t);refresh(0);
    $("camera-play").disabled=bar.disabled=false;
    $("camera-play").textContent="播放";message("");
  }catch(e){if(i===ticket)message(e.message,true);}
}
$("camera-play").onclick=async()=>{
  if(!record)return;
  if(!world.paused){world.pause();front.pause();return;}
  if(world.currentTime>=Number(bar.max)-.02)seek(0);
  if(Number.isFinite(front.duration))front.currentTime=world.currentTime;
  try{await Promise.all([front.play(),world.play()]);}
  catch{front.pause();world.pause();message("视频暂时无法播放。",true);}
};
world.ontimeupdate=()=>{
  if(record && world.currentTime>Number(bar.max)){world.pause();front.pause();seek(Number(bar.max));}
  else refresh();
  if(!world.paused&&Math.abs(front.currentTime-world.currentTime)>.18)front.currentTime=world.currentTime;
};
world.onplay=()=>{$("camera-play").textContent="暂停";};
world.onpause=()=>{$("camera-play").textContent="播放";front.pause();};
world.onended=()=>front.pause();
bar.oninput=()=>{world.pause();front.pause();seek(Number(bar.value));};
$("camera-speed").onchange=e=>{front.playbackRate=world.playbackRate=Number(e.target.value);};
$("case").onchange=e=>select(e.target.value);
(async()=>{
  try{
    const q=await fetch("/camera-runs/catalog.json");if(!q.ok)throw Error();
    list=await q.json();
    if(!list.length)throw Error();
    $("case").replaceChildren(...list.map(x=>new Option(x.title,x.id)));
    $("case").disabled=false;await select(list[0].id);
  }catch{message("当前没有本机 3D 回放。先运行相机试验，再通过本机预览打开本页。",true);}
})();
})();
