// Interactive-browser smoke test. Requires separate local preview, bridge and model.
const assert=require("node:assert/strict");
const {chromium}=require(process.env.PHONEBOT_PLAYWRIGHT_MODULE||"playwright");
const fs=require("node:fs");
(async()=>{
const b=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-webgpu"]});
const result=[];
try{
const p=await b.newPage({viewport:{width:1280,height:900}});
p.on("pageerror",e=>console.log("PAGE",e.message));
p.on("console",m=>{if(m.type()==="error")console.log(m.type(),m.text().slice(0,350))});
for (const c of (process.argv.slice(2).length?process.argv.slice(2):["home-sofa","home-table","home-obstacle","home-drop"])){
 await p.goto("http://127.0.0.1:8783/simulation.html");
 await p.locator("#vd-start:enabled").waitFor();
 await p.locator("#vd-model").selectOption(process.env.PHONEBOT_TEST_MODEL || "minicpm");
 await p.locator("#vd-case").selectOption(c);
 await p.locator("#vd-start:enabled").waitFor();
 await p.locator("#vd-execute").check();
 await p.locator("#vd-start").click();
 await p.waitForFunction(()=>!document.querySelector("#vd-start").disabled,{},{timeout:220000});
 const status=await p.locator("#vd-status").textContent();
 const lines=await p.locator("#vd-log li").allTextContents();
 await p.waitForTimeout(150);
 const saved=JSON.parse(fs.readFileSync(".local/decision-engine/last-run.json"));
 assert.equal(saved.case,c);
 assert.equal(saved.model,process.env.PHONEBOT_TEST_MODEL || "minicpm");
 assert.ok(lines.length>0, "Expected browser receipts");
 assert.equal(lines.length,saved.receipts.filter(x=>x.candidate!==null).length);
 assert.ok(lines.every(x=>/^#\d+ · (前进|左转|右转|停|等)(?: [0-9.]+(?:°| cm| m))?$/.test(x)));
 const good=saved.receipts.filter(x=>x.candidate!==null);
 assert.ok(good.length>0,"No real model decisions received");
 assert.ok(good.every(x=>/^[0-9a-f]{64}$/.test(x.image_sha256)));
 assert.ok(!saved.receipts.some(x=>x.contact),"Collision in smoke test");
 if(c==="home-drop")assert.equal(saved.receipts.at(-1).reason,"camera_missing");
 if(c==="home-obstacle")assert.equal(saved.receipts.at(-1).reason,"near_obstacle");
 const r={c,status,lines,saved};result.push(r);console.log(c,status,lines.join(" | "));
 if(lines.length>1){
   const seek=p.locator("#vd-seek");
   await seek.press("Home");
   console.log("replay",await p.locator("#vd-seek-label").textContent(),await p.locator("#vd-image").evaluate(x=>[x.naturalWidth,x.naturalHeight]));
 }
 await p.locator("#video-decision").screenshot({path:".local/decision-engine/"+c+".png"});
 fs.writeFileSync(".local/decision-engine/verification.json",JSON.stringify(result,null,2));
}
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
