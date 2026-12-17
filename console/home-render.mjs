// Visual-only room dressing. All colliders and camera poses come from MuJoCo.
const SCALE=1000;
const palettes={
  daylight:{sky:0xeaf4ff,ground:0x786658,ambient:1.25,key:0xffedd4,power:2.6,position:[-2250,3050,-1280],room:0xe4dfd4},
  evening:{sky:0xffe7c1,ground:0x715754,ambient:1.08,key:0xffbd80,power:1.95,position:[1150,2200,740],room:0x8e7c72}
};
const noise=(x,y)=>{const a=Math.sin(127.1*x+311.7*y+71.1)*43758.5453;return a-Math.floor(a);};

function surface(lib,kind){
  const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=512;
  const c=canvas.getContext("2d");
  const tone=(n,d)=>`rgb(${n.map(v=>Math.max(0,Math.min(255,v+d))).join(",")})`;
  if(kind==="oak"||kind==="walnut"){
    const base=kind==="oak"?[190,153,115]:[155,112,76];
    for(let row=0;row<8;row++){
      const y=row*64, offset=(row%3)*137;
      for(let n=-1;n<4;n++){
        const x=n*392+offset, value=Math.round((noise(n,row)-.5)*(kind==="oak"?29:14));
        c.fillStyle=tone(base,value);c.fillRect(x,y,392,64);
        for(let k=2;k<63;k+=2){
          const bend=(noise(n,k+row)-.5)*8;
          c.strokeStyle=tone(base,Math.round(value+(noise(k,n+row)-.54)*37));
          c.globalAlpha=.35;c.beginPath();c.moveTo(x,y+k);c.bezierCurveTo(x+95,y+k+bend,x+220,y+k-bend,x+392,y+k);c.stroke();
        }
        c.globalAlpha=1;c.strokeStyle=tone(base,value-28);c.strokeRect(x+.5,y+.5,391,63);
      }
    }
  }else{
    const base={cloth:[171,184,172],rug:[204,187,160],paper:[185,143,94],stone:[222,215,197],wall:[244,239,228]}[kind];
    const img=c.createImageData(1024,512);
    for(let y=0;y<512;y++)for(let x=0;x<1024;x++){
      let v=(noise(x,y)-.5)*(kind==="wall"?5:17);
      if(kind==="cloth"||kind==="rug")v+=(x%4===0||y%4===0)?-10:1;
      if(kind==="stone"&&(x%256<2||y%128<2))v-=25;
      if(kind==="rug"&&(x<34||x>990||y<24||y>488)) v-=27;
      const i=4*(y*1024+x);
      img.data[i]=base[0]+v;img.data[i+1]=base[1]+v;img.data[i+2]=base[2]+v;img.data[i+3]=255;
    }
    c.putImageData(img,0,0);
  }
  const tex=new lib.CanvasTexture(canvas);
  tex.colorSpace="srgb";tex.anisotropy=4;
  if(kind==="oak"){tex.wrapS=tex.wrapT=1000;tex.repeat.set(2.2,1.65);}
  return tex;
}

// Each face has its own correct normal and UVs; bevels round furniture silhouettes.
function box(size,bevel,lib){
  const dim=size.map(v=>Math.max(.35,v)), b=Math.min(bevel,...dim.map(x=>x*.45));
  const coords=[],normals=[],uv=[],idx=[];
  const N=b>0?6:1;
  const faces=[[0,1,2,1],[0,2,1,-1],[1,2,0,1],[1,0,2,-1],[2,0,1,1],[2,1,0,-1]];
  for(const [a,j,k,sign] of faces){
    const start=coords.length/3;
    for(let v=0;v<=N;v++) for(let u=0;u<=N;u++){
      let p=[0,0,0];p[a]=sign*dim[a];p[j]=(2*u/N-1)*dim[j];p[k]=(2*v/N-1)*dim[k];
      const inner=p.map((x,i)=>Math.max(-dim[i]+b,Math.min(dim[i]-b,x)));
      let d=p.map((x,i)=>x-inner[i]),m=Math.hypot(...d);
      if(m>0)d=d.map(n=>n/m); else d[a]=sign;
      coords.push(...p.map((x,i)=>b?inner[i]+d[i]*b:x));normals.push(...d);uv.push(u/N,v/N);
    }
    for(let v=0;v<N;v++)for(let u=0;u<N;u++){
      const t=start+v*(N+1)+u,D=N+1;
      idx.push(t,t+1,t+D+1,t,t+D+1,t+D);
    }
  }
  const g=new lib.BufferGeometry();
  for(const [name,data,num] of [["position",coords,3],["normal",normals,3],["uv",uv,2]])g.setAttribute(name,new lib.BufferAttribute(new Float32Array(data),num));
  g.setIndex(idx);return g;
}

const propFiles=new Map();
async function readProp(name){
  if(!propFiles.has(name)) propFiles.set(name,fetch("/simulation-props/"+name+".glb").then(async res=>{
    if(!res.ok)return null;
    return new File([await res.blob()],name+".glb");
  }).catch(()=>null));
  return propFiles.get(name);
}
export async function createRoom(lib,stage,description,fpv,roundGeom){
  if(description.layout==="replica")return createReplicaRoom(lib,stage,description,fpv,roundGeom);
  const {geoms,pose}=description, apartment=description.layout==="apartment", root=new lib.Group(), textures={};
  const texture=name=>textures[name]??=(surface(lib,name));
  const mat=({color=0xffffff,kind,roughness=.83,emissive=0,emissiveIntensity=0}={})=>new lib.MeshStandardMaterial({color,map:kind?texture(kind):null,roughness,emissive,emissiveIntensity});
  function make(g,m,{cast=true,receive=true}={}){
    const mesh=new lib.Mesh(g,m);mesh.castShadow=cast;mesh.receiveShadow=receive;
    root.add(mesh);return mesh;
  }
  function trim(pos,size,m,bevel=2,cast=true) {
    const mesh=make(box(size,bevel,lib),m,{cast,receive:cast});mesh.position.set(...pos);return mesh;
  }
  const meshes=geoms.map(g=>{
    const n=g.name;
    if(apartment && !fpv && /^(wall_west|wall_south_)/.test(n)) return null;
    if(n.endsWith("_wall_upper")||(!fpv&&(n.endsWith("_wall") || (g.group===3 && (!apartment || n==="ceiling" || n.startsWith("header_")))))||(fpv&&["base_box","phone","caster","lt","rt"].includes(n)))return null;
    let style={}, bevel=4, shape;
    if(n==="floor"){style={kind:"oak",roughness:.73};bevel=0;}
    else if(n.includes("_wall")||n.startsWith("wall_")||n.startsWith("header_")||n==="ceiling"||n==="divider"){style={kind:"wall",color:0xeeede7};bevel=0;}
    else if(n.startsWith("sofa")||n.startsWith("apt_sofa")){style={kind:"cloth",color:0x81988c,roughness:1};bevel=45;}
    else if(n==="rug"||n==="apt_rug"){style={kind:"rug",color:0xb1a296,roughness:1};bevel=0;}
    else if(n==="kitchen_tile"||n==="bath_tile"){style={kind:"stone"};bevel=0;}
    else if(n==="package"){style={kind:"paper"};bevel=4;}
    else if(n.startsWith("goal_")){
      const tone={living:0x349a58,bed1:0x467dcc,bed2:0x9967c2,bed3:0xe8ba33,kitchen:0xe88738,bath:0xd65052};
      style={color:tone[n.slice(5)]??(n.endsWith("sofa")?0x349a58:0xe88738),roughness:.8};
    }
    else if(n.endsWith("_duvet")){style={kind:"cloth",color:[0x9caab7,0xac9290,0x92a493][Number(n[4])-1]};bevel=29;}
    else if(n.endsWith("_pillow")){style={kind:"cloth",color:0xf1e8d1};bevel=24;}
    else if(n.startsWith("bath_")){style={color:n==="bath_vanity"?0x95abaa:0xeae9dd,roughness:.35};bevel=28;}
    else if(n.startsWith("kitchen_")){style={color:n==="kitchen_sink"?0x737c80:n==="kitchen_stove"?0x303438:0xd5d0bd,roughness:.56};}
    else if(["base_box","phone","caster","lt","rt"].includes(n)) {
      style={color:n==="base_box"?0x4c8a9c:n==="phone"?0x3b4b52:0x262726,roughness:n==="phone"?.34:.8};bevel=7;
    }else style={kind:"walnut",roughness:.7};
    if(g.type===0)shape=box([description.half[0]*SCALE,description.half[1]*SCALE,.6],0,lib);
    else if(g.type===6){
      const size=g.size.map(v=>v*SCALE);
      if(n.endsWith("_wall")){size[2]=1120;shape=box(size,0,lib);shape.translate(0,0,680);}
      else if(apartment&&n.startsWith("wall_")&&!fpv){size[2]=360;shape=box(size,1,lib);shape.translate(0,0,-800);}
      else shape=box(size,bevel,lib);
    }
    else shape=roundGeom(g,lib);
    const mesh=make(shape,mat(style),{cast:!n.includes("_wall")&&n!=="ceiling"&&n!=="floor"&&!n.startsWith("goal_"),receive:!n.includes("_wall")&&n!=="ceiling"});
    mesh.name=n;mesh.matrixAutoUpdate=false;return mesh;
  });

  const warmWhite=mat({color:0xefdfd1}), glass=mat({color:0x8fb2c3,emissive:0x9dbed0,emissiveIntensity:.32});
  const ink=mat({color:0x565c4c});
  if(!apartment){
  if(!fpv){
    const alcove=mat({kind:"wall",color:0xece3d1});
    trim([0,348,-2075],[2450,348,45],alcove,4,false);
    trim([2400,348,-480],[50,348,1640],alcove,4,false);
    trim([0,34,-2021],[2400,33,9],warmWhite,2,false);
  }
  if(fpv){
    // Architectural details are attached to the room envelope, not the driving aisle.
    for(const z of [-1966,1966])trim([0,32,z],[2345,32,7],warmWhite);
    for(const x of [-2338,2338])trim([x,32,0],[6,32,1960],warmWhite);
    trim([-.9e3,1450,-1961],[740,482,9],warmWhite,7,false);
    trim([-900,1450,-1948],[690,435,6],glass,3,false);
    trim([-900,1450,-1938],[18,435,9],warmWhite,2,false);
    trim([-900,1450,-1938],[690,15,9],warmWhite,2,false);
    trim([-900,1013,-1926],[752,16,37],warmWhite,4);
    for(let i=0;i<4;i++)trim([-900,1860-i*22,-1928],[692,8,12],warmWhite,2,false);
    trim([1470,1155,-1970],[355,230,8],ink,4,false);
    trim([1470,1155,-1959],[328,203,6],mat({color:0xe9dcba}),6,false);
    for(let i=0;i<4;i++)trim([1290+i*118,1115+i*23,-1949],[48,47+i*15,4],mat({color:[0xa48465,0x798370,0xbda27f,0x8c695b][i]}),14,false).rotation.z=.32;
  }
  const seat=mat({kind:"cloth",color:0x9caf9f,roughness:1});
  const pillow=mat({kind:"cloth",color:0xc0a292,roughness:1});
  for(const x of [1139,1430,1721]){
    trim([x,369,-1678],[138,37,237],seat,25);
    trim([x,543,-1810],[135,103,48],seat,26).rotation.x=-.08;
  }
  trim([959,487,-1707],[62,77,46],pillow,18).rotation.z=-.26;
  trim([1885,481,-1740],[65,63,46],pillow,18).rotation.z=.23;
  const legs=mat({kind:"walnut"});
  for(const x of [908,1952])for(const z of [-1904,-1464])trim([x,30,z],[27,29,26],legs,5);

  for(const x of [-1750,-1170])for(const z of [-1290,-990])trim([x,166,z],[21,164,21],legs,3);
  for(const x of [1460,1780])for(const z of [1550,1880])trim([x,166,z],[17,166,17],legs,3);
  const ceramic=mat({color:0xe9dbca,roughness:.39});
  trim([1640,772,1170],[55,42,48],ceramic,23);
  for(const [x,y,z] of [[1630,834,1170],[1660,805,1168],[1614,807,1169]])trim([x,y,z],[12,33,14],mat({color:0x526f44}),8).rotation.z=(x-1640)*.018;
  trim([-1490,391,-1180],[65,9,49],mat({color:0x856153}),3);
  trim([-1480,407,-1175],[53,7,41],mat({color:0xd4bb92}),3).rotation.y=.13;
  if(geoms.some(g=>g.name==="package")){
    const tape=mat({color:0xe4ca99,roughness:.53});
    trim([-30,360.8,0],[29,.8,164],tape,0,false);
    trim([-30,319,169.4],[29,41,.9],tape,1,false);
  }

  }else if(fpv){
    // Window recesses, door casing and skirting provide continuous depth cues
    // at phone height. They dress existing colliders rather than adding blockers.
    const casing=mat({kind:"walnut",color:0xe5d6bd});
    const baseboard=mat({color:0xd2c3ad,roughness:.78});
    for(let i=0;i<geoms.length;i++){
      const g=geoms[i];
      if(!g.name.startsWith("wall_"))continue;
      const [x,y]=pose.positions[i], [a,b]=g.size;
      if(a>b){
        for(const side of [-1,1])trim([1000*x,35,-1000*y+side*(1000*b+5)],[1000*a,34,5],baseboard,2,false);
      }else{
        for(const side of [-1,1])trim([1000*x+side*(1000*a+5),35,-1000*y],[5,34,1000*b],baseboard,2,false);
      }
    }
    for(const [x,y] of [[-2930,1000],[0,1000],[2930,1000],[3000,-1180],[-3420,-1180]]){
      for(const z of [-y-72,-y+72]){
        trim([x-499,1040,z],[32,1040,11],casing,4,false);
        trim([x+499,1040,z],[32,1040,11],casing,4,false);
        trim([x,2060,z],[529,32,11],casing,4,false);
      }
    }
    for(const x of [-3190,-220,2740]){
      trim([x,1510,-3163],[528,500,8],warmWhite,7,false);
      trim([x,1510,-3149],[480,450,6],glass,2,false);
      trim([x,1510,-3137],[14,452,8],warmWhite,2,false);
      trim([x,1510,-3137],[482,13,8],warmWhite,2,false);
      trim([x,1051,-3130],[535,17,35],warmWhite,3,false);
    }
  }else{
    // Floor annotations are overview-only and never enter model frames.
    for(const [label,x,y] of description.rooms){
      const board=document.createElement("canvas");board.width=320;board.height=112;
      const c=board.getContext("2d");
      c.fillStyle="rgba(241,231,210,.93)";c.beginPath();c.roundRect(7,11,306,90,16);c.fill();
      c.fillStyle="#35312d";c.font="700 55px system-ui";c.textAlign="center";c.textBaseline="middle";c.fillText(label,160,57);
      const tex=new lib.CanvasTexture(board);tex.colorSpace="srgb";textures["room-"+label]=tex;
      const g=new lib.BufferGeometry();
      g.setAttribute("position",new lib.BufferAttribute(new Float32Array([-300,0,105,300,0,105,300,0,-105,-300,0,-105]),3));
      g.setAttribute("uv",new lib.BufferAttribute(new Float32Array([0,0,1,0,1,1,0,1]),2));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
      const m=new lib.MeshStandardMaterial({map:tex,transparent:true,depthWrite:false,roughness:1});
      make(g,m,{cast:false,receive:false}).position.set(x*SCALE,14,-y*SCALE);
    }
  }

  const replacements=[];
  if(apartment){
    // Scale the render assets inside the authored colliders, never the opposite.
    // Overlay has no effect on calls to MuJoCo or the placement safety check.
    for (const [asset,match] of [["sofa_02",g=>g.name==="apt_sofa_base"],["vintage_day_bed",g=>/^bed_\d_frame$/.test(g.name)]]){
      const file=await readProp(asset);
      if(!file)continue;
      try{
        const parsed=await lib.parseModel(file,{renderer:stage.renderer});
        const source=parsed.root;
        const wrap=new lib.Group();wrap.add(source);
        let bounds=new lib.Box3().setFromObject(wrap),size=bounds.getSize(new lib.Vector3());
        if(asset==="vintage_day_bed" && size.x>size.z) wrap.rotation.y=Math.PI/2;
        if(asset==="sofa_02" && size.x<size.z) wrap.rotation.y=Math.PI/2;
        bounds=new lib.Box3().setFromObject(wrap);size=bounds.getSize(new lib.Vector3());
        if([size.x,size.y,size.z].some(a=>!Number.isFinite(a)||a<40))continue;
        for(const [i,g] of geoms.entries()){
          if(!match(g))continue;
          const node=new lib.Group();node.add(wrap.clone(true));
          const [a,b]=g.size.map(v=>v*SCALE);
          const sizeFactor=Math.min(2*a/size.x,2*b/size.z, (asset==="sofa_02"?900:700)/size.y);
          const [x,y]=pose.positions[i];
          node.scale.setScalar(sizeFactor);
          const center=bounds.getCenter(new lib.Vector3());
          node.position.set(x*SCALE-center.x*sizeFactor, -bounds.min.y*sizeFactor, -y*SCALE-center.z*sizeFactor);
          node.name="PBR:"+asset;
          node.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
          root.add(node);replacements.push(node.name);
          geoms.forEach((part,j)=>{
            const sameBed=asset==="vintage_day_bed"&&part.name.startsWith(g.name.replace("frame",""));
            if(meshes[j]&&(j===i||sameBed||(asset==="sofa_02"&&part.name==="apt_sofa_back")))meshes[j].visible=false;
          });
        }
      }catch(error){
        console.warn("Optional local scene asset failed:",asset,error.message);
      }
    }
  }

  stage.scene.children.filter(o=>o.isLight).forEach(o=>stage.scene.remove(o));
  stage.scene.environmentIntensity=.22;
  const sky=new lib.HemisphereLight(0xffffff,0x786658,1);
  const key=new lib.DirectionalLight(0xffffff,1);
  key.castShadow=true; key.target.position.set(0,0,0);
  const extent=apartment?6500:3200;
  Object.assign(key.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:40,far:apartment?14800:8200});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048,2048);key.shadow.bias=-.00055;key.shadow.normalBias=9;key.shadow.radius=4;
  stage.renderer.shadowMap.enabled=true;
  // Mounted practical lights produce a falloff and clear occlusion across the
  // doorway. World units are mm, so inverse-square intensity is in mm units.
  let practical=null, bounce=null;
  if(apartment){
    practical=new lib.SpotLight(0xffe6ca,2500000,5600,0.88,.58,2);
    practical.position.set(-250,2220,480);practical.target.position.set(200,80,-960);
    practical.castShadow=true;practical.shadow.mapSize.set(1024,1024);
    practical.shadow.camera.near=70;practical.shadow.camera.far=5600;
    practical.shadow.bias=-.00055;practical.shadow.normalBias=7;
    bounce=new lib.SpotLight(0xffd6a2,1600000,5500,.93,.70,2);
    bounce.position.set(260,2210,-2320);bounce.target.position.set(-100,190,-1600);
    stage.scene.add(practical,practical.target,bounce,bounce.target);
  }
  stage.scene.add(sky,key,key.target);
  function light(preset){
    const a=palettes[preset]??palettes.daylight;
    sky.color.setHex(a.sky);sky.groundColor.setHex(a.ground);sky.intensity=apartment?(preset==="evening"?.40:.62):a.ambient;
    key.color.setHex(a.key);key.intensity=a.power;key.position.set(...a.position.map(x=>apartment?1.7*x:x));
    if(apartment){
      const evening=preset==="evening";
      practical.color.setHex(evening?0xffc287:0xe8f0f7);practical.intensity=evening?4100000:3300000;
      bounce.color.setHex(evening?0xffd9ac:0xe1f1ff);bounce.intensity=evening?2150000:1560000;
    }
    stage.scene.background.setHex(a.room);glass.emissiveIntensity=preset==="evening"?.04:.32;
    stage.requestRender();
  }
  writeMatrices(meshes,pose);
  stage.addModel({root,sourceUnit:{label:"毫米",mmPerUnit:1},format:"stl",warnings:[]},"PhoneBot home");
  stage.setActiveMaterial("original");
  light("daylight");
  return {meshes,light,replacements,dispose:()=>Object.values(textures).forEach(texture=>texture.dispose())};
}

async function createReplicaRoom(lib,stage,description,fpv,roundGeom){
  const file=await readProp("replica-apartment");
  if(!file)throw new Error("公寓素材未就绪");
  // Match the geometry actually used to build MuJoCo collision boxes.
  const digest=[...new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer()))]
    .map(byte=>byte.toString(16).padStart(2,"0")).join("");
  if(digest!==description.asset_sha256)throw new Error("公寓画面与碰撞不是同一版本");
  const parsed=await lib.parseModel(file,{renderer:stage.renderer});
  const root=new lib.Group(), home=parsed.root;
  // glTF scene is authored in metres, the viewer uses millimetres.
  const width=new lib.Box3().setFromObject(home).getSize(new lib.Vector3()).x;
  if(width>6&&width<10)home.scale.multiplyScalar(1000);
  else if(!(width>6000&&width<10000)) throw new Error("住宅模型尺寸不正确");
  root.add(home);
  home.traverse(o=>{
    if(!fpv&&o.name.includes("_ceiling"))o.visible=false;
    if(o.isMesh){o.castShadow=false;o.receiveShadow=false;}
  });
  const meshes=description.geoms.map(g=>{
    const marker=g.name.startsWith("goal_");
    const car=["base_box","phone","caster","lt","rt"].includes(g.name);
    if(!marker&&(!car||fpv))return null;
    const geometry=g.type===6?box(g.size.map(v=>v*SCALE),3,lib):roundGeom(g,lib);
    const color=marker?(g.name.endsWith("living")?0x37b36b:0xff9136):0x405761;
    const node=new lib.Mesh(geometry,new lib.MeshStandardMaterial({color,roughness:.7}));
    node.matrixAutoUpdate=false;node.name=g.name;root.add(node);return node;
  });
  writeMatrices(meshes,description.pose);
  stage.addModel({root,sourceUnit:{label:"毫米",mmPerUnit:1},format:"glb",warnings:[]},"ReplicaCAD apartment");
  stage.setActiveMaterial("original");
  return {meshes,light:()=>stage.requestRender(),dispose:()=>{}};
}

export function writeMatrices(meshes,pose){
  for(let i=0;i<meshes.length;i++){
    if(!meshes[i])continue;
    const [x,y,z]=pose.positions[i],m=pose.matrices[i];
    meshes[i].matrix.set(m[0],m[1],m[2],x*SCALE,m[6],m[7],m[8],z*SCALE,-m[3],-m[4],-m[5],-y*SCALE,0,0,0,1);
    meshes[i].matrixWorldNeedsUpdate=true;
  }
}
