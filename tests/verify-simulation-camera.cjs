// Run against the local preview and bridge, no model inference is needed.
const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE || "playwright");
const assert=require("node:assert/strict");
(async()=>{
const b=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
try{
 const p=await b.newPage({viewport:{width:1440,height:900}});
 await p.route("**/console/video-decision.mjs",async route=>{
  const orig=await route.fetch();
  await route.fulfill({response:orig,body:(await orig.text())+"\nwindow.stageForTest=()=>views[0].v.stage;window.fpvForTest=()=>views[1].v.stage;"});
 });
 await p.goto("http://127.0.0.1:8783/simulation.html");
 await p.locator("#vd-case").selectOption("home-sofa");
 await p.locator("#vd-start:enabled").waitFor({timeout:20000});
 const cv=p.locator("#vd-scene"),r=await cv.boundingBox();
 await p.mouse.move(r.x+r.width*.52,r.y+r.height*.56);
 await p.mouse.down();
 await p.mouse.move(r.x+r.width*.50,r.y+r.height*.50,{steps:20});
 const drag=await p.evaluate(()=>{const c=stageForTest().camera;return [c.near,c.far,...c.position.toArray()]});
 assert.ok(drag.every(Number.isFinite) && drag[0]>=20 && drag[1]>drag[0]);
 await p.mouse.up();
 await p.reload();
 await p.locator("#vd-case").selectOption("home-sofa");
 await p.locator("#vd-start:enabled").waitFor({timeout:20000});
 const s=await p.evaluate(async()=>{
   const v=stageForTest(),c=v.camera; v.navigation.interrupt(); c.position.set(-840,415,1280);
   v.controls.target.set(1430,390,-1680); c.lookAt(v.controls.target);v.controls.update();
   await v.captureNextFrame();
   return [c.near,c.far,...c.position.toArray(),fpvForTest().camera.near];
 });
 console.log("eye inside scene",s);
 assert.deepEqual(s,[20,8000,-840,415,1280,25]);
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
