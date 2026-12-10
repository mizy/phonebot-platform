const test=require("node:test"), assert=require("node:assert/strict");
const {demos,evaluate,validate,at}=require("../console/replay.js");
const [link,straight,failed]=demos();
test("demo cases exercise both verdicts, and interpolation moves the pose",()=>{
  assert.equal(evaluate(straight).status,"pass");
  assert.equal(evaluate(link).status,"pass");
  assert.equal(evaluate(failed).status,"fail");
  assert.ok(at(link,2).x>at(link,0).x);
});
test("missing sample continuity cannot pass",()=>{
  const r=structuredClone(link);r.frames.splice(8,3);
  assert.equal(evaluate(validate(r)).status,"unknown");
});
test("a restart after reconnect fails no matter whether later it stops",()=>{
  const r=structuredClone(link);r.frames.find(f=>f.t>3.4).enabled=true;
  assert.equal(evaluate(validate(r)).status,"fail");
});
test("missing end of reconnect window cannot pass",()=>{
  const r=structuredClone(link);r.frames=r.frames.filter(f=>f.t<3.5);
  assert.equal(evaluate(validate(r)).status,"unknown");
});
test("timestamps cannot reverse and an unknown schema is rejected",()=>{
  const r=structuredClone(link);r.frames[1].t=0;
  assert.throws(()=>validate(r),/时间/);
  assert.throws(()=>validate({...link,schema:"another"}),/v1/);
});
test("a transient collision is captured even if the robot ends stationary",()=>{
  const r=structuredClone(link);r.frames[20].contact=true;
  assert.equal(evaluate(validate(r)).status,"fail");
});
test("interpolate yaw across ±pi without pointing in the opposite direction",()=>{
  const r=structuredClone(link);r.frames[0].yaw=3.13;r.frames[1].yaw=-3.13;
  assert.ok(Math.abs(at(validate(r),.008).yaw)>3);
});
