const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
 try{
  const p=await browser.newPage(),output=[];
  p.on("websocket",s=>s.on("framereceived",({payload})=>output.push(JSON.parse(payload))));
  await p.goto("http://127.0.0.1:8783/simulation.html");
  await p.locator("#vd-start:enabled").waitFor({timeout:20000});
  if(process.env.PB_MODEL)await p.locator("#vd-model").selectOption(process.env.PB_MODEL);
  await p.locator("#vd-execute").check();
  const cmd=p.locator("#vd-command");
  for(const [instruction,unit,target,tolerance] of [["左转60°","deg",60,1.5],["前进30厘米","m",.30,.009]]){
   output.length=0;
   await cmd.fill(instruction);
   await cmd.press("Enter");
   await p.waitForFunction(()=>!document.querySelector("#vd-start").disabled,{},{timeout:60000});
   const rows=output.filter(x=>x.type==="receipt");
   const result=output.find(x=>x.type==="ended");
   console.log(instruction,result?.reason,rows.map(x=>[x.candidate,x.proposal,x.motion,x.fault]));
   assert.equal(result?.reason,"motion_complete",await p.locator("#vd-status").textContent());
   assert.ok(rows.length>1);
   assert.equal(rows[0].candidate,unit==="deg"?"left":"forward");
   assert.ok(rows.every(x=>!x.contact&&x.image_sha256));
   assert.equal(rows[0].proposal[unit==="deg"?"angle_deg":"distance_m"],target);
   assert.equal(rows.at(-1).motion.unit,unit);
   assert.ok(Math.abs(rows.at(-1).motion.actual-target)<=tolerance);
   assert.equal(await p.locator("#vd-log li").count(),1);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
