const $=id=>document.getElementById(id);
const section=$("chassis-assembly"), canvas=$("assembly-canvas"), status=$("assembly-status");
const backup=$("assembly-fallback"), partLabel=$("assembly-part");
const controls=[...section.querySelectorAll("button")];
let viewer=null, started=false;

for(const b of controls)b.disabled=true;
const lazy=new IntersectionObserver(entries=>{
  if(entries.some(e=>e.isIntersecting)){
    lazy.disconnect(); void start();
  }
},{rootMargin:"300px"});
lazy.observe(section);

async function start(){
  if(started)return;
  started=true;
  let releaseMenu=()=>{};
  try{
    const [sdk,res]=await Promise.all([import("./vendor/mz-3d-viewer.mjs"),fetch("cad/assets/phonebot-chassis.json")]);
    if(!res.ok)throw Error("assembly not found");
    const data=await res.json();
    const {createModelViewer,Group,Mesh,BufferGeometry,BufferAttribute,MeshStandardMaterial,
      createNavCube,createContextMenu,createRegionSelection,bindCanvasClick}=sdk;
    viewer=await createModelViewer(canvas,{edges:true,background:0xeef3eb});
    const {stage}=viewer;
    stage.setProjection("orthographic");
    stage.setGridVisible(false);
    stage.setPickMode("part");
    createNavCube(stage,$("assembly-nav"));
    let mode="assembled", focus="", ticket=0;
    const stepName={base:"底盘与脚轮",drive:"电机与车轮",phone:"手机固定",wiring:"USB 和动力走线"};
    const groups={
      base:new Set(["base","drive"]),
      drive:new Set(["base","drive"]),
      phone:new Set(["base","phone"]),
      wiring:new Set(["base","phone","power","wiring","drive"]),
    };
    function updatePart(name){
      partLabel.hidden=!name;partLabel.textContent=name||"";
    }
    function draw(){
      ticket++;updatePart("");
      const root=new Group();
      for(const p of data.parts){
        if(focus&&!groups[focus].has(p.group))continue;
        const raw=p.vertices, q=new Float32Array(raw.length);
        for(let i=0;i<q.length;i+=3){
          q[i]=raw[i];q[i+1]=raw[i+2];q[i+2]=-raw[i+1];
        }
        const b=new BufferGeometry();
        b.setAttribute("position",new BufferAttribute(q,3));
        b.setIndex(p.triangles);
        b.computeVertexNormals();
        const mat=new MeshStandardMaterial({color:p.color,roughness:.78,metalness:.02,flatShading:true});
        const piece=new Mesh(b,mat);
        piece.name=p.label;
        if(mode==="exploded")piece.position.set(p.explode[0],p.explode[2],-p.explode[1]);
        root.add(piece);
      }
      viewer.clear();
      stage.addModel({root,sourceUnit:{label:"毫米",mmPerUnit:1},format:"step",warnings:[]},"PhoneBot 装配");
      stage.setActiveMaterial("original");
      stage.setStandardView("iso",false);
      status.textContent=(focus?stepName[focus]:"整车") + " · " + root.children.length + " 个组件 · "+(mode==="exploded"?"装配方向展开":"装配位置");
      canvas.dataset.parts=String(root.children.length);
      canvas.dataset.layout=mode;
      for(const b of section.querySelectorAll("[data-layout]"))b.setAttribute("aria-pressed",String(b.dataset.layout===mode));
      for(const b of section.querySelectorAll("[data-step]"))b.setAttribute("aria-pressed",String(b.dataset.step===focus));
    }
    canvas.addEventListener("pointermove",async e=>{
      if(e.buttons||e.pointerType!=="mouse")return;
      const k=++ticket;
      const hit=await stage.pick(e.clientX,e.clientY,{inspect:true}).catch(()=>null);
      if(k!==ticket)return;
      stage.setHoveredSurface(hit);
      updatePart(hit?.mesh?.name);
    });
    canvas.addEventListener("pointerleave",()=>{ticket++;stage.setHoveredSurface(null);updatePart("");});
    const events=new AbortController();
    const region=createRegionSelection(stage,canvas,()=>{},()=>{ticket++;updatePart("");});
    bindCanvasClick(canvas,async e=>{
      const hit=await stage.pick(e.clientX,e.clientY,{inspect:true}).catch(()=>null);
      stage.selectHit(hit);updatePart(hit?.mesh?.name);
    },events.signal);
    canvas.addEventListener("keydown",e=>{
      const dir={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]}[e.key];
      if(dir){stage.rotateView(...dir);e.preventDefault();}
      if(e.key==="Home"){stage.setStandardView("iso",false);e.preventDefault();}
    });
    releaseMenu=createContextMenu(stage,canvas,{
      activateModel:id=>stage.setActive(id), selectPart:i=>stage.selectPart(i),
      startRegion:()=>region.start(),
      hideSelection:()=>stage.hideSelectedParts(), isolateSelection:()=>stage.isolateSelectedParts(),
      ghostSelection:()=>stage.toggleSelectedGhost(),
      fitAll:()=>stage.fitToScene(),
      fitPart:i=>stage.fitToPart(i), hidePart:i=>stage.setPartVisible(i,false),
      isolatePart:i=>stage.isolatePart(i), hideModel:id=>stage.setVisible(id,false),
      showAll:()=>{stage.showAllParts();stage.selectPart(null);},
      resetView:()=>stage.setStandardView("iso",false),
      setStyle:s=>void stage.setDisplayStyle(s)
    });
    for(const b of section.querySelectorAll("[data-layout]"))b.onclick=()=>{
      mode=b.dataset.layout;
      if(mode==="assembled")focus="";
      draw();
    };
    for(const b of section.querySelectorAll("[data-step]"))b.onclick=()=>{
      focus=focus===b.dataset.step?"":b.dataset.step;
      mode=focus?"exploded":"assembled";
      draw();
    };
    $("assembly-reset").onclick=()=>stage.setStandardView("iso",false);
    draw();backup.hidden=true;canvas.hidden=false;canvas.dataset.renderer=viewer.backend;
    for(const b of controls)b.disabled=false;
    window.addEventListener("pagehide",e=>{if(!e.persisted){events.abort();releaseMenu();viewer.dispose();}},{once:true});
  }catch(e){
    if(viewer){releaseMenu();viewer.dispose();viewer=null;}
    console.error("Assembly viewer:",e);
    status.textContent="当前浏览器未能启动互动 3D，已显示三视图；可下载 STEP。";
    backup.hidden=false;canvas.hidden=true;$("assembly-nav").hidden=true;
  }
}
