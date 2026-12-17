const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
 try{
  const page=await browser.newPage(), events=[], errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  page.on("requestfailed",r=>errors.push(r.url()));
  page.on("response",r=>{if(r.status()>=400)errors.push([r.status(),r.url()])});
  page.on("websocket",s=>s.on("framereceived",({payload})=>{
    const e=JSON.parse(payload);
    if(e.type==="receipt"||e.type==="ended")events.push(e);
    if(e.proposal||e.type==="ended")console.log(e.frame_id,e.proposal,e.image_sha256?.slice(0,12),e.goal_error_m,e.reason);
  }));
  await page.goto("http://127.0.0.1:8783/simulation.html");
  const start=page.locator("#vd-start:enabled");
  await start.waitFor();
  assert.equal(await page.inputValue("#vd-case"),"replica-living");
  assert.deepEqual(await page.locator("#vd-model option").evaluateAll(items=>items.map(i=>i.value)),["minicpm","qwen"]);
  const model=process.env.PB_MODEL||"minicpm";
  await page.selectOption("#vd-model",model);
  await page.check("#vd-execute");
  await page.fill("#vd-command","穿过走廊，绕过沙发，到客厅入口停下");
  await start.click();
  await start.waitFor({timeout:300000});
  const rows=events.filter(e=>e.type==="receipt"), decisions=rows.filter(e=>e.proposal);
  console.log(await page.innerText("#vd-status"),rows.at(-1)?.motion,rows.at(-1)?.goal_error_m,errors);
  assert.ok(decisions.length>=2,"first action must lead to another model call");
  assert.ok(decisions[0].motion && decisions[1].frame_id>decisions[0].frame_id);
  assert.ok(decisions[0].image_sha256 && decisions[1].image_sha256);
  assert.notEqual(decisions[0].image_sha256,decisions[1].image_sha256);
  assert.equal(await page.locator("#vd-log li").count(),decisions.length);
  assert.equal(events.at(-1).type,"ended");
  assert.ok(rows.every(e=>!e.contact&&e.model===model));
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
