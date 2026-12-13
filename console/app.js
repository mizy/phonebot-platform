(() => {
  "use strict";
  const api=PhoneBotReplay, $=id=>document.getElementById(id);
  const demo=api.demos(), xml="http://www.w3.org/2000/svg";
  const storeKey="phonebot:replay:records:v1", noteKey="phonebot:replay:notes:v1";
  let imported=[], notes={}, selection=demo[0], time=0, speed=1, playing=false, raf=0, prev=0;
  let project, duration=1, route=[], wire=[], peak=1;
  const key=r=>r.source==="demo"?"demo:"+r.id:"import:"+r.id;
  const el=(tag,txt,cls)=>{
    const p=document.createElement(tag);
    if(txt!=null)p.textContent=txt;
    if(cls)p.className=cls;
    return p;
  };
  function notice(message,error=false){
    const n=$("notice"); n.textContent=message;n.hidden=!message;n.classList.toggle("error",error);
  }
  function save(key,data){
    try{localStorage.setItem(key,JSON.stringify(data));return true;}
    catch{return false;}
  }
  try {
    const stored=JSON.parse(localStorage.getItem(storeKey)||"[]");
    if(Array.isArray(stored)) for(const r of stored) { try {imported.push(api.validate(r));} catch{} }
    const n=JSON.parse(localStorage.getItem(noteKey)||"{}");
    if(n&&typeof n==="object"&&!Array.isArray(n))notes=n;
  } catch {}
  const displayStatus=(r,v)=>r.source==="demo"?{status:"demo",label:"演示 · 非验收"}:v;
  function updateList(){
    const f=$("filter").value, list=(f==="imported"?imported:f==="demo"?demo:[...imported,...demo]);
    $("count").textContent=String(list.length).padStart(2,"0");
    $("run-list").replaceChildren(...list.map(r=>{
      const b=el("button",null,"run-row");b.type="button";
      b.setAttribute("aria-current",String(key(r)===key(selection)));
      const tag=r.source==="demo"?"演示":api.evaluate(r).label;
      b.append(el("span",r.title),el("small",r.scenario+" / "+tag));
      b.onclick=()=>select(r);
      return b;
    }));
    if(!list.length)$("run-list").append(el("p","还没有本地导入记录。","muted"));
  }
  function bounds(frames){
    const x=frames.map(p=>p.x),y=frames.map(p=>p.y);
    const xmin=Math.min(...x),xmax=Math.max(...x),ymin=Math.min(...y),ymax=Math.max(...y);
    const scale=Math.min(650/Math.max(.32,xmax-xmin),260/Math.max(.24,ymax-ymin));
    return {scale,at:p=>[380+(p.x-(xmax+xmin)/2)*scale,195-(p.y-(ymax+ymin)/2)*scale]};
  }
  const path=pts=>pts.map((p,i)=>(i?"L":"M")+p[0].toFixed(2)+","+p[1].toFixed(2)).join("");
  const num=(x,d=2)=>Number.isFinite(x)?x.toFixed(d):"—";
  function refreshPlot(){
    const frames=selection.frames, geom=bounds(frames);
    project=geom.at;duration=frames.at(-1).t;
    const stride=Math.max(1,Math.ceil(frames.length/900));
    wire=frames.filter((x,i)=>i%stride===0||i===frames.length-1);
    route=wire.map(project);
    $("track").setAttribute("d",path(route));
    $("scale").textContent="每格 "+num(26/geom.scale,2)+" m";
    const [x0,y0]=route[0];$("origin").setAttribute("cx",x0);$("origin").setAttribute("cy",y0);
    const dots=selection.events.map(e=>{
      const c=document.createElementNS(xml,"circle"),[x,y]=project(api.at(selection,e.t));
      c.setAttribute("cx",x);c.setAttribute("cy",y);c.setAttribute("r","4.5");c.setAttribute("class","event-dot");
      return c;
    });
    $("map-events").replaceChildren(...dots);
    peak=Math.max(.05,...frames.map(p=>Math.abs(p.v)));
    const data=wire.map(p=>[8+744*p.t/duration,70-57*Math.abs(p.v)/peak]);
    const d=path(data);
    $("chart-path").setAttribute("d",d);
    $("chart-fill").setAttribute("d",d+"L752,70 L8,70 Z");
    $("seek").max=String(duration);
    $("duration").textContent=num(duration)+" s";
  }
  function frame(t){
    time=Math.max(0,Math.min(duration,t));
    const p=api.at(selection,time), start=selection.frames[0], xy=project(p);
    $("bot").setAttribute("transform","translate("+xy[0].toFixed(2)+" "+xy[1].toFixed(2)+") rotate("+(-p.yaw*180/Math.PI).toFixed(2)+")");
    const travelled=[];
    for(let i=0;i<wire.length&&wire[i].t<=time;i++)travelled.push(route[i]);
    travelled.push(xy);$("traveled").setAttribute("d",path(travelled));
    $("time").textContent=num(time)+" s";
    $("seek").value=String(time);
    $("seek").setAttribute("aria-valuetext",num(time)+" 秒");
    $("vel").textContent=num(p.v)+" m/s";
    $("dist").textContent=num(Math.hypot(p.x-start.x,p.y-start.y))+" m";
    $("yaw").textContent=num(Math.atan2(Math.sin(p.yaw-start.yaw),Math.cos(p.yaw-start.yaw))*180/Math.PI,1)+"°";
    $("chart-now").setAttribute("x1",8+744*time/duration);
    $("chart-now").setAttribute("x2",8+744*time/duration);
  }
  function stop(){
    playing=false;cancelAnimationFrame(raf);prev=0;$("play").textContent=time>=duration?"重播":"播放";
  }
  $("replay").addEventListener("workflow:leave", stop);
  function tick(now){
    if(!playing)return;
    const dt=prev?(now-prev)/1e3:0;prev=now;frame(time+dt*speed);
    if(time>=duration)stop();else raf=requestAnimationFrame(tick);
  }
  function inspect(){
    const v=api.evaluate(selection), status=displayStatus(selection,v), cfg=selection.config;
    $("badge").textContent=status.label;$("badge").dataset.state=status.status;
    $("verdict-note").textContent=selection.source==="demo"?"示例轨迹，非 Webots 输出。试算："+v.label+"。":v.note;
    $("metrics").replaceChildren(...v.items.map(m=>{
      const li=el("li"), label=el("span",m.label), state=el("span",m.ok==null?"待验证":m.ok?"符合":"未达标","metric-state");
      state.dataset.ok=String(m.ok);
      let val=m.value==null?"无测量":m.value===Infinity?"没有在时限内撤销":typeof m.value==="number"?num(m.value,m.unit==="°"?1:0)+" "+m.unit:m.value;
      if(m.limit!=null)val+=" / 门槛 "+(m.cmp==="min"?"≥ ":"≤ ")+m.limit+" "+m.unit;
      li.append(label,state);if(m.limit!=null)li.append(el("small",val));return li;
    }));
    $("events").replaceChildren(...selection.events.map(e=>{
      const b=el("button",null,"event-row");b.type="button";
      b.append(el("span",num(e.t)+" s","event-time"),el("span",e.label));
      b.onclick=()=>{stop();frame(e.t);};
      return b;
    }));
    if(!selection.events.length)$("events").append(el("p","这条记录没有事件标记。","muted"));
    $("meta").replaceChildren(...[
      "场景 "+selection.scenario+" · 工况 "+selection.profile,
      "版本 "+(cfg.revision||"未提供"),
      (cfg.webotsVersion||"未标 Webots 版本")+" · "+(cfg.stepMs==null?"未标步长":cfg.stepMs+" ms")
    ].map(x=>el("span",x)));
    $("notes").value=String(notes[key(selection)]||"").slice(0,1000);
    $("remove").hidden=selection.source==="demo";
  }
  function select(r){
    stop();selection=r;time=0;
    $("run-title").textContent=r.title;
    $("run-kicker").textContent=r.scenario+" / "+(r.source==="demo"?"内置演示":r.profile);
    refreshPlot();frame(0);$("play").textContent="播放";updateList();inspect();
  }
  $("import").onclick=()=>$("file").click();
  $("filter").onchange=updateList;
  $("file").onchange=async e=>{
    const f=e.target.files[0];
    if(!f)return;
    try {
      if(f.size>api.MAX_BYTES)throw new Error("文件大于 8 MiB，请先拆分回放记录。");
      const r=api.validate(JSON.parse(await f.text()));
      if(r.source!=="webots")throw new Error("演示仅用内置列表；导入应为 source=webots 的记录。");
      if(imported.some(x=>x.id===r.id))throw new Error("这个记录 ID 已存在；请移出旧记录或用一个新 ID。");
      if(imported.length>=20)throw new Error("本地列表最多 20 条，请先归档不需要的记录。");
      imported.unshift(r);$("filter").value="all";select(r);
      notice(save(storeKey,imported)?"本地记录已导入，没有上传。":"已导入本页；浏览器存储不足，刷新前请导出。");
    } catch(error) {
      notice(error instanceof SyntaxError?"JSON 格式不正确，当前记录未改变。":error.message,true);
    } finally {e.target.value="";}
  };
  $("play").onclick=()=>{
    if(playing){stop();return;}
    if(time>=duration)frame(0);
    playing=true;prev=0;$("play").textContent="暂停";raf=requestAnimationFrame(tick);
  };
  $("seek").oninput=e=>{stop();frame(Number(e.target.value));};
  $("speed").onchange=e=>{speed=Number(e.target.value);};
  $("chart").onclick=e=>{
    const box=$("chart").getBoundingClientRect();
    if(box.width>0){stop();frame(((e.clientX-box.left)/box.width*760-8)/744*duration);}
  };
  $("notes").onchange=e=>{
    notes[key(selection)]=e.target.value;
    if(!save(noteKey,notes))notice("备注还在本页，但浏览器没有保存。",true);
  };
  $("remove").onclick=()=>{
    if(selection.source==="demo")return;
    const id=selection.id;
    imported=imported.filter(r=>r.id!==id);
    const saved=save(storeKey,imported);
    $("filter").value="all";select(imported[0]||demo[0]);
    notice(saved?"记录已移出本地列表，原始文件不受影响。":"已移出本页，但浏览器没有保存，原始文件不受影响。");
  };
  $("download").onclick=()=>{
    const name=selection.id.replace(/[^\p{L}\d_.-]/gu,"_").slice(0,80)||"phonebot-run";
    const blob=new Blob([JSON.stringify(selection,null,2)+"\n"],{type:"application/json"});
    const a=document.createElement("a"), url=URL.createObjectURL(blob);
    a.href=url;a.download=name+".json";document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  select(demo[0]);
})();
