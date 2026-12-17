import {createRoom,writeMatrices} from "./home-render.mjs";
const el=id=>document.getElementById(id);
const start=el("vd-start"), stop=el("vd-stop"), status=el("vd-status"), log=el("vd-log");
const photo=el("vd-image"), cameraCanvas=el("vd-camera"), sceneCanvas=el("vd-scene");
const seek=el("vd-seek"), seekLabel=el("vd-seek-label");
const model=el("vd-model"), light=el("vd-light"), pick=el("vd-case"), execute=el("vd-execute"), reconnect=el("vd-reconnect");
const imageLabel=el("vd-image-label").querySelector("small");
let socket=null, views=null, epoch=0, busy=false, ready=false, history=[], sceneDef=null, lastImage=null;
const command=el("vd-command"), form=el("vd-command-form");
const placement=el("vd-placement"), jogs=[...placement.querySelectorAll("[data-jog]")];
const keys={KeyW:"forward",KeyA:"left",KeyS:"reverse",KeyD:"right"};
let editor=null, editorEpoch=0, editing=false, spawn=null, spawnLayout=null, pendingJog=false;
let heldKey=null, repeat=null, initialChoice=true;
const replicaOptions=el("vd-replica-options"), replicaCredit=el("vd-scene-credit");
const allowReplica = new URL(location.href).searchParams.get("scene") !== "legacy";
const localUrl="ws://127.0.0.1:8784";
function controls(){
  start.disabled=busy||!ready||!model.value||pendingJog;
  stop.disabled=!busy;
  pick.disabled=busy;
  model.disabled=busy||!ready||!model.value;
  light.disabled=busy||layoutFor(pick.value)==="replica";
  execute.disabled=busy;
  command.disabled=busy;
  start.textContent=execute.checked?"开启":"预览提议";
  reconnect.hidden=busy||ready;
  jogs.forEach(b=>b.disabled=busy||!ready);
}
function disposeViews(list){for(const {v,room} of list??[]){v.dispose();room?.dispose();}}

const WIDTH=640, HEIGHT=360, SCALE=1000;
const words={forward:"前进",left:"左转",right:"右转",stop:"停",hold:"等"};
const reasons={quantity_out_of_bounds:"支持转 1°–360° 或前进 2 cm–3 m",destination_unavailable:"此户型没有该目的地，请切回三室一厅",spawn_unavailable:"这个起点不在可通行区域，请重置或重新摆放",near_obstacle:"近障拦停",camera_missing:"相机断帧",decision_timeout:"模型超时",
  invalid_frame:"无效图像",invalid_model_response:"模型输出无效",shadow:"影子模式",
  repeated_turns:"连续原地转向 8 次，已停",repeated_hold:"连续等待 3 次，已停",model_stop:"模型提议停车，未验证完成",
  step_limit:"达到步数上限，未判定到达",arrived:"到达并停稳",operator_stop:"手动停止",contact:"接触障碍",
  model_unavailable:"模型未加载，请换一款重试",simulator_busy:"另一个窗口正在仿真"};
const txt=x=>words[x]??x??"—";
const why=x=>reasons[x]??x??"通过";
const conciseNumber=n=>Number(n.toFixed(2)).toString();
const quantity=(n,unit)=>unit==="deg"?conciseNumber(n)+"°":n>=1?conciseNumber(n)+" m":conciseNumber(n*100)+" cm";
const describe=(action,p)=>p?.angle_deg>0?txt(action)+" "+quantity(p.angle_deg,"deg"):
  p?.distance_m>0?txt(action)+" "+quantity(p.distance_m,"m"):txt(action);

function geometry({type,size},lib){
  const [x,y,z]=size.map(v=>SCALE*v);
  let points,indices;
  if(type===5||type===2){
    points=[];indices=[];
    const rings=type===5?[[-y,x],[y,x]]:Array.from({length:9},(_,i)=>[x*Math.cos(i*Math.PI/8),x*Math.sin(i*Math.PI/8)]);
    for(const [h,r] of rings)for(let k=0;k<24;k++){
      const t=k*Math.PI/12;points.push(Math.cos(t)*r,Math.sin(t)*r,h);
    }
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<24;j++){
      const a=i*24+j,b=i*24+(j+1)%24;indices.push(a,b,b+24,a,b+24,a+24);
    }
    for(let j=1;j<23;j++){
      const n=(rings.length-1)*24;indices.push(0,j+1,j,n,n+j,n+j+1);
    }
  }else{
    const a=type===0?2450:x,b=type===0?2085:y,c=type===0?.6:z;
    points=[-a,-b,-c,a,-b,-c,a,b,-c,-a,b,-c,-a,-b,c,a,-b,c,a,b,c,-a,b,c];
    indices=[0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7];
  }
  const g=new lib.BufferGeometry();
  g.setAttribute("position",new lib.BufferAttribute(new Float32Array(points),3));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

async function createStages(sceneDef){
  const lib=await import("./vendor/mz-3d-viewer.mjs");
  const made=[];
  try{
    for(const [canvas,fpv] of [[sceneCanvas,false],[cameraCanvas,true]]){
      const v=await lib.createModelViewer(canvas,{edges:false,background:0xeae8dc});
      made.push({v,fpv});
      v.stage.setGridVisible(false);
      // The CAD default falls to 1 µm when the camera enters the room AABB,
      // even with no nearby visible face. Use millimeter-scale lens limits here.
      // The overview sphere encloses the authored room and car at every pose.
      const replica=sceneDef.layout==="replica";
      const apartment=sceneDef.layout==="apartment";
      const envelope=replica?10000:apartment?6400:4400;
      v.stage.navigation.updateDepthRange=()=>{
        const camera=v.stage.camera;
        let near=25,far=replica?19000:apartment?14000:8000;
        if(!fpv){
          camera.updateWorldMatrix(true,false);
          const centerDepth=-camera.matrixWorldInverse.elements[14];
          near=Math.max(20,centerDepth-envelope);
          far=Math.max(8000,centerDepth+envelope);
        }
        if(near!==camera.near||far!==camera.far){
          camera.near=near;camera.far=far;camera.updateProjectionMatrix();
        }
      };
      const room=await createRoom(lib,v.stage,sceneDef,fpv,geometry);
      if(!fpv){
        v.stage.setStandardView("iso",false);
        v.stage.camera.position.set(...(replica?[-7450,11900,15100]:apartment?[-5280,8540,7240]:[-3740,3480,4640]));
        v.stage.controls.target.set(0,125,0);
        v.stage.camera.lookAt(v.stage.controls.target);
        v.stage.controls.update();
      }
      Object.assign(made.at(-1),{room,canvas});
    }
    return made;
  }catch(e){ disposeViews(made); throw e; }
}

function place(pose,fov){
  for(const {v,fpv,room} of views){
    writeMatrices(room.meshes,pose);
    const stage=v.stage;
    if(fpv){
      const c=stage.camera,[x,y,z]=pose.camera_pos,m=pose.camera_mat;
      c.position.set(x*SCALE,z*SCALE,-y*SCALE);
      c.up.set(m[1],m[7],-m[4]);
      const target=c.position.clone().addScaledVector(c.position.clone().set(-m[2],-m[8],m[5]),1000);
      // Keep controls target consistent with the externally-set mounted camera.
      stage.controls.target.copy(target);
      c.lookAt(target);
      c.fov=fov;c.aspect=WIDTH/HEIGHT;c.updateProjectionMatrix();c.updateMatrixWorld(true);
    }
    stage.requestRender();
  }
}

async function cameraImage(){
  const source=await views[1].v.stage.captureNextFrame();
  const img=new Image();img.src=source;await img.decode();return img;
}

async function capture(){
  const img=await cameraImage();
  const out=document.createElement("canvas");out.width=WIDTH;out.height=HEIGHT;
  out.getContext("2d").drawImage(img,0,0,WIDTH,HEIGHT);
  return out.toDataURL("image/jpeg",.84);
}

async function scan(request,same){
  const out=document.createElement("canvas");out.width=WIDTH;out.height=HEIGHT;
  const ctx=out.getContext("2d");
  for(const [i,pose] of request.poses.entries()){
    if(!same())return null;
    status.textContent=`起点环视 · ${i+1}/4`;
    place(pose,sceneDef.fov);
    const frame=await cameraImage();
    if(!same())return null;
    ctx.drawImage(frame,(i%2)*WIDTH/2,Math.floor(i/2)*HEIGHT/2,WIDTH/2,HEIGHT/2);
  }
  place(request.poses[0],sceneDef.fov);
  return out.toDataURL("image/jpeg",.87).split(",")[1];
}

async function present(p,valid){
  const sameRoom=views && sceneDef.layout===p.layout;
  if(!sameRoom){
    disposeViews(views);views=null;
    const fresh=await createStages(p);
    if(!valid()){disposeViews(fresh);return false;}
    views=fresh;
  }else if(!valid())return false;
  sceneDef=p;
  views.forEach(v=>v.room.light(light.value));
  place(p.pose,p.fov);
  return true;
}

function close(reason){
  ++epoch;const old=socket;socket=null;
  if(old?.readyState===WebSocket.OPEN && busy)old.send(JSON.stringify({type:"stop"}));
  old?.close();busy=false;controls();
  seek.disabled=history.length===0;
  if(reason) status.textContent=reason;
}

const layoutFor=c=>c.startsWith("replica-")?"replica":c.startsWith("apt-")?"apartment":c==="home-obstacle"?"obstacle":"demo";
function clearHold(){
  heldKey=null;
  clearInterval(repeat);
  repeat=null;
}
function endEditor(){
  ++editorEpoch;const old=editor;editor=null;old?.close();
  editing=false;pendingJog=false;clearHold();
}
function preview(){
  endEditor();
  ready=false;controls();reconnect.hidden=true;
  status.textContent="正在加载家居场景…";
  const ws=editor=new WebSocket(localUrl), token=editorEpoch;
  const same=()=>token===editorEpoch;
  const fail=(reason)=>{if(same()){ready=false;endEditor();controls();status.textContent=reason;}};
  ws.onopen=()=>ws.send(JSON.stringify({type:"preview",case:pick.value,
    ...(spawn&&spawnLayout===layoutFor(pick.value)?{spawn}:{})}));
  ws.onerror=()=>fail("本机仿真服务未连接");
  ws.onclose=()=>fail("本机仿真服务未连接");
  ws.onmessage=async event=>{
    if(!same())return;
    try{
      const p=JSON.parse(event.data);
      if(p.type==="catalog"){
        replicaOptions.disabled=!p.replica_available;
        if(initialChoice){
          initialChoice=false;
          if(p.replica_available&&allowReplica){
            pick.value="replica-living";
            preview();return;
          }
        }
        const prev=model.value;
        model.replaceChildren(...p.models.map(m=>{
          const opt=new Option(m.label+(m.available?"":"（未就绪）"),m.id);
          opt.disabled=!m.available;return opt;
        }));
        model.value=([...model.options].find(o=>!o.disabled&&o.value===prev)??[...model.options].find(o=>!o.disabled))?.value??"";
      }else if(p.type==="scene"||p.type==="placed"){
        if(p.type==="scene"){
          if(!await present(p,same))return;
          spawnLayout=p.layout;
          replicaCredit.hidden=p.layout!=="replica";
          el("vd-light-label").hidden=p.layout==="replica";
          command.placeholder=p.layout==="replica"?"例如：转 60°、前进 30 厘米、去客厅":"例如：转 60°、前进 30 厘米、去厨房";
        }else if(!busy)place(p.pose,sceneDef.fov);
        if(!same()||busy)return;
        spawn=p.spawn;
        const jpeg=await capture();
        if(!same()||busy)return;
        photo.src=jpeg;photo.alt="第一视角起点预览";
        imageLabel.textContent="起点预览";
        ready=editing=true;pendingJog=false;controls();
        status.textContent=p.moved===false?"前方不可摆放":model.value?"可摆放起点，或直接运行":"场景已就绪 · 无可用本机模型";
      }
    }catch(e){fail("未能绘制场景："+e.message);}
  };
}

function jog(direction){
  if(busy||!ready||pendingJog||editor?.readyState!==WebSocket.OPEN)return;
  // Keep the previous run available until the user actually edits the setup.
  if(history.length){history=[];log.replaceChildren();seek.disabled=true;seekLabel.textContent="无记录";}
  pendingJog=true;controls();editor.send(JSON.stringify({type:"jog",direction}));
}
photo.addEventListener("click",()=>photo.focus({preventScroll:true}));
photo.addEventListener("keydown",event=>{
  const direction=keys[event.code];
  if(!direction||event.metaKey||event.ctrlKey||event.altKey||busy||!editing)return;
  event.preventDefault();
  if(event.repeat||heldKey===event.code)return;
  clearHold();heldKey=event.code;jog(direction);
  repeat=setInterval(()=>jog(direction),115);
});
window.addEventListener("keyup",event=>{if(event.code===heldKey)clearHold();});
photo.addEventListener("blur",clearHold);
window.addEventListener("blur",clearHold);
jogs.forEach(button=>{button.onclick=()=>jog(button.dataset.jog);});

form.onsubmit=event=>{
  event.preventDefault();
  if(busy||!ready||!model.value||pendingJog)return;
  clearHold();
  const instruction=command.value.trim();
  const token=++epoch;busy=true;controls();
  history=[];lastImage=null;seek.disabled=true;seekLabel.textContent="无记录";
  log.replaceChildren();status.textContent="正在连接本机仿真…";
  const ws=socket=new WebSocket(localUrl);
  const same=()=>token===epoch;
  ws.onopen=()=>ws.send(JSON.stringify({type:"start",case:pick.value,shadow:!execute.checked,model:model.value,lighting:light.value,spawn,instruction}));
  ws.onmessage=async({data})=>{
    try{
      if(!same())return;
      const p=JSON.parse(data);
      if(p.type==="loading"){
        status.textContent="准备模型 · "+p.model;
      }else if(p.type==="error"){
        close(why(p.reason));
      }else if(p.type==="scene"){
        if(!await present(p,same))return;
        status.textContent="运行中 · "+p.model;ws.send(JSON.stringify({type:"ready"}));
      }else if(p.type==="scan"){
        if(!Array.isArray(p.poses)||p.poses.length!==4)throw new Error("环视角度不完整");
        const image=await scan(p,same);
        if(same()&&image){
          status.textContent="环视完成 · "+model.selectedOptions[0].textContent;
          ws.send(JSON.stringify({type:"scan_result",mission:p.mission,image}));
        }
      }else if(p.type==="pose"){
        if(!same())return;
        place(p.pose,sceneDef.fov);
        if(p.drop){lastImage=null;photo.removeAttribute("src");photo.alt="模拟断帧";imageLabel.textContent="相机断开";return;}
        const frame=await capture();
        if(!same())return;
        lastImage=frame;photo.src=frame;photo.alt="车载帧 "+p.frame_id;
        imageLabel.textContent="车载帧 · #"+p.frame_id;
        ws.send(JSON.stringify({mission:p.mission,frame_id:p.frame_id,image:frame.split(",")[1]}));
      }else if(p.type==="receipt"){
        if(views)place(p.pose,sceneDef.fov);
        if(p.motion&&execute.checked){
          const {unit,actual,target}=p.motion;
          status.textContent=`${unit==="deg"?"已转":"已前进"} ${quantity(Math.max(0,actual),unit)} / ${quantity(target,unit)}`;
        }
        if(p.candidate==="hold")status.textContent="等待，下一帧重新判断";
        if(p.proposal){
          const row=document.createElement("li");
          row.textContent=`#${p.frame_id} · ${describe(p.candidate,p.proposal)}`;
          log.append(row);log.scrollTop=log.scrollHeight;
        }
        const id=p.frame_id;
        history.push({pose:p.pose,image:lastImage,id});
        seek.max=String(history.length-1);seek.value=seek.max;seekLabel.textContent="帧 #"+id;
      }else if(p.type==="ended"){
        const label={motion_complete:"已按角度或距离完成",motion_incomplete:"未达到要求的角度或距离",spin_complete:"已完成一整圈",spin_preview:"已给出转向；勾选「让小车执行」可实际转圈",
          spin_direction_unconfirmed:"模型没有给出可用转向，本轮未执行",spin_incomplete:"未转满一圈，本轮结束",
          near_obstacle:"近障停车",contact:"接触障碍，已停",camera_missing:"车载画面中断，已停",decision_timeout:"模型超时，已停"};
        close(label[p.reason]??why(p.reason));
      }
    }catch(e){if(same())close("仿真帧未送达："+e.message);}
  };
  ws.onerror=()=>{if(same()){ready=false;close("本机仿真服务未连接");}};
  ws.onclose=()=>{if(same())close("本轮连接已关闭，动作已撤销");};
};
stop.onclick=()=>close("手动停止");
pick.onchange=()=>{if(spawnLayout!==layoutFor(pick.value)||!["apartment","replica"].includes(spawnLayout))spawn=null;history=[];log.replaceChildren();seek.disabled=true;seekLabel.textContent="无记录";preview();};
model.onchange=controls;
execute.onchange=controls;
command.addEventListener("keydown",e=>{if(e.key==="Enter"&&(e.isComposing||e.keyCode===229))e.preventDefault();});
light.onchange=()=>{if(!busy){history=[];log.replaceChildren();seekLabel.textContent="无记录";preview();}};
reconnect.onclick=preview;
window.addEventListener("pagehide",()=>{close();endEditor();disposeViews(views);views=null;});
window.addEventListener("pageshow",e=>{if(e.persisted)preview();});

seek.oninput=()=>{
  if(socket||!views||!sceneDef)return;
  const sample=history[Number(seek.value)];
  if(!sample)return;
  place(sample.pose,sceneDef.fov);
  if(sample.image)photo.src=sample.image;else photo.removeAttribute("src");
  photo.alt=sample.image?"车载帧 "+sample.id:"模拟断帧";
  seekLabel.textContent="帧 #"+sample.id;
  imageLabel.textContent=sample.image?"回放 · #"+sample.id:"回放 · 相机断开";
};
preview();
