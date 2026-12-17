const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/console/video-decision.mjs",async route=>{
   const file=await route.fetch();
   await route.fulfill({response:file,body:(await file.text())+
    "\nwindow.viewMountQA=()=>({views,sceneDef});"});
  });
  await p.goto("http://127.0.0.1:8783/simulation.html");
  await p.locator("#vd-start:enabled").waitFor({timeout:30000});
  const result=await p.evaluate(()=>{
   const {views,sceneDef}=window.viewMountQA(),c=views[1].v.stage.camera;
   const lens=sceneDef.lens;
   const pos=c.position.toArray();
   const fwd=c.getWorldDirection(c.position.clone()).toArray();
   const horizon= c.position.clone().add(c.getWorldDirection(c.position.clone()).setY(0).normalize().multiplyScalar(10000));
   const h=horizon.project(c);
   return {lens,pos,fwd,horizonY:(1-h.y)*180,hfov:2*Math.atan(Math.tan(c.fov*Math.PI/360)*c.aspect)*180/Math.PI,
      capturedW:document.querySelector("#vd-image").naturalWidth,
      assets:views.map(v=>v.room.replacements)};
  });
  assert.ok(Math.abs(result.pos[1]-128)<5,JSON.stringify(result));
  assert.ok(Math.abs(result.fwd[1])<.01);
  assert.ok(Math.abs(result.horizonY-180)<2);
  assert.ok(Math.abs(result.hfov-106)<.01);
  assert.equal(result.capturedW,640);
  if(process.env.PB_FURNISHED==="1")assert.ok(result.assets.every(a=>a.length===4),JSON.stringify(result.assets));
  assert.deepEqual(errors,[]);
  if(process.env.PB_MOUNT_SCREENSHOT)await p.screenshot({path:process.env.PB_MOUNT_SCREENSHOT,fullPage:true});
  console.log(JSON.stringify(result,null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
