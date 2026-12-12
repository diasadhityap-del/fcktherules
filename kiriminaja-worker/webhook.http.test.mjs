import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

const API_KEY="sandbox-test-api-key";
const ORDER="FTRS-SBX-7057547772";
const AWB="MOCK-FTRS-SBX-7057547772";

function makeKV(){
  const values=new Map();
  return {
    values,
    async get(key,type){
      const value=values.get(key);
      if(value===undefined)return null;
      if(type==="json")return JSON.parse(value);
      return value;
    },
    async put(key,value){values.set(key,String(value));}
  };
}
function makeEnv(EVENTS=makeKV()){
  return {EVENTS,KIRIMINAJA_API_KEY:API_KEY,KIRIMINAJA_ENV:"sandbox"};
}
function callback(payload,authorization){
  return new Request("https://worker.test/kiriminaja/webhook",{
    method:"POST",
    headers:authorization?{"Authorization":authorization,"Content-Type":"application/json"}:{"Content-Type":"application/json"},
    body:JSON.stringify(payload)
  });
}
async function send(env,payload,authorization="Bearer "+API_KEY){
  return worker.fetch(callback(payload,authorization),env);
}
async function readTimeline(env,order=ORDER){
  return await env.EVENTS.get("sandbox:timeline:"+order,"json")||[];
}

test("HTTP webhook acknowledges an authenticated Sandbox delivery",async()=>{
  const env=makeEnv();
  const response=await send(env,{method:"finished_packages",data:[{order_id:ORDER,awb:AWB,date:"2026-12-12T15:49:02Z",finished_at:"2026-12-12T15:49:02Z"}]});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.success,true);
  assert.equal(body.received,true);
  assert.equal(body.sandbox_events,1);
  assert.equal((await readTimeline(env))[0].status_code,300);
});

test("HTTP webhook rejects missing and invalid Bearer authorization",async()=>{
  for(const auth of [null,"Bearer wrong-key","Basic "+API_KEY]){
    const env=makeEnv();
    const response=await send(env,{method:"shipped_packages",data:[{order_id:ORDER,awb:AWB}]},auth);
    assert.equal(response.status,401);
    assert.equal((await response.json()).error.id,"UNAUTHORIZED");
    assert.equal((await readTimeline(env)).length,0);
  }
});

test("HTTP webhook rejects malformed JSON with a stable error envelope",async()=>{
  const env=makeEnv();
  const req=new Request("https://worker.test/kiriminaja/webhook",{
    method:"POST",headers:{"Authorization":"Bearer "+API_KEY,"Content-Type":"application/json"},body:"{broken"
  });
  const response=await worker.fetch(req,env);
  assert.equal(response.status,400);
  assert.equal((await response.json()).error.id,"INVALID_JSON");
});

test("HTTP webhook acknowledges but does not store non-Sandbox order IDs",async()=>{
  const env=makeEnv();
  const response=await send(env,{method:"finished_packages",data:[{order_id:"LIVE-ORDER-1",awb:"REAL-AWB"}]});
  assert.equal(response.status,200);
  assert.equal((await response.json()).sandbox_events,0);
  assert.equal((await readTimeline(env)).length,0);
});

test("repeated identical provider callback does not duplicate timeline rows",async()=>{
  const env=makeEnv();
  const payload={method:"shipped_packages",data:[{order_id:ORDER,awb:AWB,date:"2026-12-12T15:44:00Z",shipped_at:"2026-12-12T15:44:00Z"}]};
  const first=await send(env,payload);
  const second=await send(env,payload);
  assert.equal(first.status,200);
  assert.equal(second.status,200);
  assert.equal((await readTimeline(env)).length,1);
});

test("problem shipment callback retains a changed reason as a new update",async()=>{
  const env=makeEnv();
  for(const reason of ["alamat tidak jelas","penerima tidak ada"]){
    const response=await send(env,{method:"problem_packages",data:[{order_id:ORDER,awb:AWB,date:"2026-12-12T16:00:00Z",reason}]});
    assert.equal(response.status,200);
  }
  const rows=await readTimeline(env);
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(x=>x.reason),["alamat tidak jelas","penerima tidak ada"]);
});

test("one callback batch stores only valid Sandbox package rows",async()=>{
  const env=makeEnv();
  const response=await send(env,{method:"finished_packages",data:[
    {order_id:ORDER,awb:AWB,finished_at:"2026-12-12T15:49:02Z"},
    {order_id:"LIVE-ORDER-1",awb:"REAL-AWB",finished_at:"2026-12-12T15:49:02Z"}
  ]});
  assert.equal(response.status,200);
  assert.equal((await response.json()).sandbox_events,1);
  assert.equal((await readTimeline(env)).length,1);
});


test("HTTP callback retry without provider timestamp stays idempotent",async()=>{
  const env=makeEnv();
  const payload={method:"processed_packages",data:[{order_id:ORDER,awb:AWB}]};
  const first=await send(env,payload);
  const second=await send(env,payload);
  assert.equal(first.status,200);
  assert.equal(second.status,200);
  assert.equal((await first.json()).success,true);
  assert.equal((await second.json()).success,true);
  const rows=await readTimeline(env);
  assert.equal(rows.length,1);
  assert.equal(rows[0].event_time,null);
});

test("HTTP webhook accepts a separately configured webhook Bearer secret",async()=>{
  const env=makeEnv();
  env.KIRIMINAJA_WEBHOOK_SECRET="dedicated-webhook-secret";
  const response=await send(env,{method:"finished_packages",data:[{order_id:ORDER,awb:AWB,finished_at:"2026-12-12T15:49:02Z"}]},"Bearer dedicated-webhook-secret");
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.success,true);
  assert.equal(body.sandbox_events,1);
});
