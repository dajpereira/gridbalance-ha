const test = require("node:test");
const assert = require("node:assert/strict");
const {advise} = require("../dist/gridbalance-ha.js");
const stamp = Date.parse("2026-01-10T04:05:00Z");
function run(settings={},changes={},now=stamp,zone="UTC",extra={}){
  const cfg={capacity_kwh:12,max_ev_a:16,max_dc_w:2500,line_a:25,grid_w:5000,
    target_pct:85,grid_v:230,battery_v:50,load_basis:"included",invert_battery:true};
  const states={...extra};
  const initial={grid:[3.61,"kW"],load:[2600],battery:[-940],car:[1840],soc:[48,"%"]};
  for (const [k,[value,unit="W",age=0]] of Object.entries({...initial,...changes})){
    cfg[k]="sensor.demo_"+k;
    states[cfg[k]]={state:String(value),attributes:{unit_of_measurement:unit},last_updated:new Date(now-age*1000).toISOString()};
  }
  return advise({...cfg,...settings},states,now,zone);
}
test("reserve the EV minimum, round DC up, give remaining amps to EV",()=>{
  const p=run();
  assert.deepEqual([p.base,p.gap,p.minutes,p.minimum,p.amps,p.dcA,p.reason],[825,4440,170,6,10,35,"pace"]);
  assert.equal(Math.round(p.projected),4987);
  assert.deepEqual(p,run({load_basis:"excluded"},{load:[760]}));
  assert.deepEqual(p,run({invert_battery:false},{battery:[940]}));
});
test("priorities, measured voltages and HA overrides",()=>{
  const car=run({night_priority:"ev"});
  assert.deepEqual([car.amps,car.dcA,car.risk],[16,5,true]);
  const bat=run({}, {priority:["Bateria"],voltage:[230,"V"],battery_voltage:[50,"V"]});
  assert.deepEqual([bat.amps,bat.dcA],[6,50]);
  const full=run({}, {target:[48,"%"],limit:[4,"kW"],end:["06:05:00"]});
  assert.deepEqual([full.limit,full.left,full.dcA,full.reason],[4000,120,0,"met"]);
});
test("no assumed session, pending reservation, denied battery charge and no 6A headroom",()=>{
  const idle=run({}, {car:[0],active:["off"]});
  assert.deepEqual([idle.amps,idle.dcA],[0,40]);
  assert.equal(run({}, {pending:["on"]}).stop,"pending");
  assert.equal(run({}, {allowed:["off"]}).dcA,0);
  const pause=run({}, {load:[5700]});
  assert.deepEqual([pause.reason,pause.amps,pause.dcA],["pause",0,0]);
});
test("never turn missing data into a zero power reading",()=>{
  for (const grid of [["unavailable"],[1,"kWh"],["unknown"],[1,"W",125],[1,"W",-20]]){
    assert.equal(run({}, {grid}).amps,undefined);
  }
  assert.equal(run({}, {soc:[40,"%",3600]}).stop,"stale");
  assert.equal(run({}, {soc:[40,"%",1100]}).socAge,18);
  assert.equal(run({grid:"sensor.demo_load"}).stop,"duplicate");
  assert.equal(run({capacity_kwh:null}).stop,"config");
  assert.equal(run({night_priority:"other"}).stop,"priority");
  assert.equal(run({}, {active:["off"]}).stop,"inconsistent");
  assert.equal(run({}, {battery:[300]}).stop,"discharge");
});
test("clipping and import spikes",()=>{
  assert.equal(run({line_a:20}).limit,4600);
  assert.equal(run({}, {grid:[5800]}).stop,"peak");
  const peak=run({}, {grid:[5500]});
  assert.equal(peak.dcA,0);
  assert.ok(peak.amps<=6);
  assert.equal(run({}, {grid:[5201]}).reason,"reduce");
});
test("HA time zone, midnight, cutoff, DST, no schedule outside the specified time",()=>{
  assert.equal(run({}, {},Date.parse("2026-01-10T07:00Z")).stop,"outside");
  assert.equal(run({}, {},Date.parse("2026-01-10T06:55Z")).dcA,0);
  assert.equal(run({night_start:"22:00"}, {},Date.parse("2026-01-10T23:15Z")).left,465);
  assert.equal(run({}, {},Date.parse("2026-03-29T00:00Z"),"Europe/Lisbon").left,360);
  assert.equal(run({}, {},Date.parse("2026-10-24T23:00Z"),"Europe/Lisbon").left,480);
  assert.equal(run({}, {},stamp,"Bogus").stop,"clock");
  assert.equal(run({night_end:"00:00"}).stop,"clock");
});
test("single-phase budget and step invariants",()=>{
  for(const night_priority of ["auto","ev","battery"])
    for(const soc of [0,48,85,100])
      for(let load=1840;load<=6840;load+=100){
        const p=run({night_priority},{soc:[soc,"%"],load:[load]});
        assert.ok(!p.stop);
        assert.ok(p.amps===0 || (p.amps>=6 && p.amps<=16));
        assert.ok(p.dcA%5===0 && p.dcA<=50 && p.dcA>=0);
        assert.ok(p.evW+p.batteryW<=p.budget+1e-8);
        if(soc>=85) assert.equal(p.dcA,0);
      }
});

test("live overrides expire, persistent helpers may remain unchanged",()=>{
  for (const [key,value,unit] of [["allowed","on",""],["pending","off",""],
        ["active","on",""],["limit",5000,"W"],["target",85,"%"],
        ["end","07:00",""],["priority","auto",""]]) {
    const p=run({}, {[key]:[value,unit,86400]});
    assert.deepEqual(p,{stop:"stale",key});
    assert.equal(run({}, {[key]:[value,unit,124]}).stop,undefined);
  }
  assert.equal(run({target:"sensor.demo_soc"}).stop,"duplicate");
  const states={"input_boolean.permission":{state:"on",last_updated:"2025-01-01T00:00:00Z"}};
  assert.equal(run({allowed:"input_boolean.permission"},{},stamp,"UTC",states).amps,10);
});
test("whole installation cap at 20 A includes domestic load",()=>{
  const p=run({line_a:20,grid_w:6000,max_dc_w:3000,max_ev_a:32,night_priority:"battery"},
    {grid:[2380],load:[2380],battery:[0],car:[1380]});
  assert.deepEqual([p.limit,p.base,p.budget,p.amps,p.dcA,Math.round(p.projected)],
    [4600,1065,3535,6,40,4573]);
});
