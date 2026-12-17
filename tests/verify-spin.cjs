const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:900}});
  let received=[],sent=[];
  p.on("websocket",ws=>{
   ws.on("framereceived",({payload})=>received.push(JSON.parse(payload)));
   ws.on("framesent",({payload})=>sent.push(JSON.parse(payload)));
  });
  await p.goto("http://127.0.0.1:8783/simulation.html");
  await p.locator("#vd-start:enabled").waitFor({timeout:20000});
  if(process.env.PB_MODEL)await p.locator("#vd-model").selectOption(process.env.PB_MODEL);
  const cmd=p.locator("#vd-command"),run=p.locator("#vd-start");
  await p.locator("#vd-execute").check();
  await cmd.fill("原地顺时针转一圈");
  await run.click();
  await p.waitForFunction(()=>!document.querySelector("#vd-start").disabled,{},{timeout:105000});
  const receipts=received.filter(x=>x.type==="receipt");
  const final=receipts.at(-1);
  const ended=received.find(x=>x.type==="ended");
  assert.equal(ended?.reason,"spin_complete",await p.locator("#vd-status").textContent());
  assert.ok(receipts.length>=20);
  assert.equal(final.spin_direction,"right");
  assert.ok(final.spin_deg>358.5&&final.spin_deg<361.5);
  assert.ok(receipts.every(r=>r.image_sha256&&!r.contact));
  assert.deepEqual(receipts.filter(r=>r.candidate!==null).map(r=>r.candidate),["right"]);
  console.log("spin",receipts.length,final.spin_deg,"in-place drift approx",Math.hypot(
    final.pose.camera_pos[0]-received.find(x=>x.type==="pose").pose.camera_pos[0],
    final.pose.camera_pos[1]-received.find(x=>x.type==="pose").pose.camera_pos[1]));
  received=[];sent=[];
  await p.locator("#vd-execute").uncheck();
  await cmd.fill("去客厅");
  await run.click();
  await p.locator("#vd-log li").first().waitFor({timeout:30000});
  assert.equal(received.find(x=>x.type==="scan")?.poses.length??0,4);
  assert.equal(sent.filter(x=>x.type==="scan_result").length,1);
  assert.ok(received.find(x=>x.type==="receipt").image_sha256);
  console.log("nav preview",received.find(x=>x.type==="receipt").candidate);
  await p.locator("#vd-start:enabled").waitFor();
  assert.equal(received.at(-1).reason,"shadow");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
