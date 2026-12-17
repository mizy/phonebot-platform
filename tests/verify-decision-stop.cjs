const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
 try{
  const page=await browser.newPage(),rows=[],errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  page.on("requestfailed",r=>errors.push(r.url()));
  page.on("websocket",s=>s.on("framereceived",({payload})=>{
   const r=JSON.parse(payload);
   if(r.type==="receipt"||r.type==="ended")rows.push(r);
  }));
  await page.goto("http://127.0.0.1:8783/simulation.html");
  const start=page.locator("#vd-start:enabled");
  await start.waitFor();
  await page.selectOption("#vd-model",process.env.PB_MODEL||"minicpm");
  await page.check("#vd-execute");
  await page.fill("#vd-command","转一圈");
  await start.click();
  await page.locator("#vd-log li").first().waitFor({timeout:75000});
  await page.click("#vd-stop");
  assert.equal(await page.innerText("#vd-status"),"手动停止");
  assert.ok(rows.at(-1).motion.actual<358.5);
  console.log("operator stop",rows.at(-1).motion);
  await page.selectOption("#vd-case","home-drop");
  await start.waitFor();
  rows.length=0;
  await start.click();
  await start.waitFor({timeout:60000});
  assert.equal(rows.at(-1).reason,"camera_missing");
  assert.equal(rows.at(-2).executed,"stop");
  assert.equal(rows.at(-2).proposal,null);
  assert.equal(await page.locator("#vd-log li").count(),1);
  console.log(await page.innerText("#vd-status"),rows.at(-2).frame_id,errors);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
