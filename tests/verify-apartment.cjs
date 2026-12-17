const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
const url="http://127.0.0.1:8783/simulation.html?scene=legacy";
(async()=>{
 const b=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
 try{
  const p=await b.newPage({viewport:{width:1440,height:900}}),placed=[],errors=[], first=[], jpeg=[];
  let boot;
  p.on("pageerror",e=>errors.push(e.message));
  p.on("websocket",s=>{
   s.on("framesent",({payload})=>{const j=JSON.parse(payload);if(j.frame_id===1&&j.image)jpeg.push(j.image)});
   s.on("framereceived",({payload})=>{const j=JSON.parse(payload);
    if(j.type==="scene"&&!j.model)boot=j;
    if(j.type==="placed")placed.push(j);
    if(j.type==="pose"&&j.frame_id===1)first.push(j.pose);
   });
  });
  await p.goto(url);
  await p.locator("#vd-start:enabled").waitFor({timeout:25000});
  assert.equal(boot.layout,"apartment");assert.equal(boot.rooms.length,7);
  const image=p.locator("#vd-image");
  const startImage=await image.getAttribute("src");
  await image.click();await p.keyboard.down("KeyW");await p.waitForTimeout(2850);await p.keyboard.up("KeyW");
  await p.waitForTimeout(250);
  assert.ok(placed.at(-1).spawn[1]>1.14,JSON.stringify(placed.at(-1)?.spawn));
  assert.notEqual(startImage,await image.getAttribute("src"));
  const yaw=placed.at(-1).spawn[2];
  await p.keyboard.press("KeyD");await p.waitForTimeout(210);
  assert.ok(placed.at(-1).spawn[2]<yaw,"D turns the heading clockwise");
  const saved=placed.at(-1);
  for(let i=0;i<2;i++){
   await p.locator("#vd-start").click();
   await p.waitForFunction(()=>document.querySelectorAll("#vd-log li").length>=1||!document.querySelector("#vd-start").disabled,{},{timeout:45000});
   assert.ok(await p.locator("#vd-log li").count(),await p.locator("#vd-status").textContent());
   assert.ok(first[i].camera_pos.every((v,k)=>Math.abs(v-saved.pose.camera_pos[k])<1e-7));
   assert.ok(first[i].camera_mat.every((v,k)=>Math.abs(v-saved.pose.camera_mat[k])<1e-7));
   assert.equal(first[i].time,0);
   await p.locator("#vd-start:enabled").waitFor();
  }
  assert.equal(jpeg[0],jpeg[1],"the same start pose sends the same first frame");
  if(process.env.PHONEBOT_APARTMENT_DESKTOP) await p.screenshot({path:process.env.PHONEBOT_APARTMENT_DESKTOP,fullPage:true});
  await p.setViewportSize({width:390,height:844});
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  if(process.env.PHONEBOT_APARTMENT_SCREENSHOT) await p.screenshot({path:process.env.PHONEBOT_APARTMENT_SCREENSHOT,fullPage:true});
  console.log("PASS room entry, steering, identical first frame on both runs, 390 px layout",saved.spawn);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
