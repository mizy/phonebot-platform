const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
 try{
  const p=await b.newPage({viewport:{width:1440,height:900}}),inputs=[],frames=[],results=[],errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.on("websocket",s=>{
   s.on("framesent",({payload})=>{const m=JSON.parse(payload);if(m.type==="start")inputs.push(m);if(m.image)frames.push(m.image);});
   s.on("framereceived",({payload})=>{const m=JSON.parse(payload);if(m.type==="receipt")results.push(m);});
  });
  await p.goto("http://127.0.0.1:8783/simulation.html?scene=legacy");
  await p.locator("#vd-start:enabled").waitFor({timeout:25000});
  if(process.env.PB_MODEL) await p.locator("#vd-model").selectOption(process.env.PB_MODEL);
  const pic=p.locator("#vd-image"), input=p.locator("#vd-command");
  assert.equal(await pic.evaluate(x=>x.naturalWidth),640);
  const daylight=await pic.getAttribute("src");
  if(process.env.PB_DAY) await p.screenshot({path:process.env.PB_DAY,fullPage:true});
  await p.locator("#vd-light").selectOption("evening");
  await p.locator("#vd-start:enabled").waitFor({timeout:20000});
  assert.notEqual(daylight,await pic.getAttribute("src"));
  if(process.env.PB_NIGHT) await p.screenshot({path:process.env.PB_NIGHT,fullPage:true});
  await p.locator("#vd-light").selectOption("daylight");
  await p.locator("#vd-start:enabled").waitFor({timeout:20000});
  for(const text of ["向左转","向右转"]){
    await input.fill(text);
    await input.press("Enter");
    await p.waitForFunction(()=>document.querySelector("#vd-status").textContent==="影子模式",{},{timeout:35000});
    assert.equal(await p.locator("#vd-log li").count(),1);
    assert.equal(inputs.at(-1).instruction,text);
    assert.equal(inputs.at(-1).shadow,true);
    assert.equal(results.at(-1).executed,"stop");
    assert.ok(results.at(-1).candidate);
    console.log(text, results.at(-1).candidate, results.at(-1).latency_ms);
  }
  assert.equal(frames.length,2);
  assert.equal(frames[0],frames[1]);
  assert.ok(results.every(r=>r.image_sha256===results[0].image_sha256 && !r.fault));
  if(process.env.PB_COMMAND_QUALITY==="1")assert.deepEqual(results.map(r=>r.candidate),["left","right"]);
  await p.setViewportSize({width:390,height:844});
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
