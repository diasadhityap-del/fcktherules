import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSandboxWebhook, dedupeWebhookRows, selectLatestWebhookRow, chooseActiveSchedule, WEBHOOK_CODES, REQUEST_PICKUP_PATH, SUPPORTED_PACKAGE_TYPE_ID, resolveInsuranceAmount, buildSandboxRequestPickupPayload } from "./worker.js";

const ORDER="FTRS-SBX-7057547772";
const AWB="MOCK-FTRS-SBX-7057547772";
const RECEIVED="2026-12-12T16:00:00.000Z";
const CASES=[
 ["processed_packages",105,{date:"2026-12-12T13:00:00.000Z"}],
 ["shipped_packages",200,{shipped_at:"2026-12-12T14:00:00.000Z"}],
 ["finished_packages",300,{finished_at:"2026-12-12T15:00:00.000Z"}],
 ["returned_packages",400,{returned_at:"2026-12-12T15:00:00.000Z"}],
 ["canceled_packages",900,{rejected_at:"2026-12-12T15:00:00.000Z"}],
 ["problem_packages",500,{date:"2026-12-12T15:00:00.000Z",reason:"alamat tidak jelas"}],
 ["return_finished_packages",400,{date:"2026-12-12T15:00:00.000Z"}]
];
test("normalizes every documented lifecycle event and canonical status code",()=>{
 for(const [method,code,extra] of CASES){
  const rows=normalizeSandboxWebhook({method,data:[{order_id:ORDER,awb:AWB,...extra}],packages:[{order_id:ORDER,awb:AWB,status:200}]},RECEIVED);
  assert.equal(rows.length,1,method); assert.equal(rows[0].status_code,code,method); assert.equal(rows[0].order_id,ORDER,method);
 }
 assert.deepEqual(WEBHOOK_CODES,{processed_packages:105,shipped_packages:200,canceled_packages:900,finished_packages:300,returned_packages:400,problem_packages:500,return_finished_packages:400});
});
test("rejects order IDs outside FTRS Sandbox namespace",()=>{
 assert.deepEqual(normalizeSandboxWebhook({method:"shipped_packages",data:[{order_id:"LIVE-ORDER-1",awb:"X"}]},RECEIVED),[]);
});
test("keeps one normalized row per valid data item in a batch",()=>{
 const rows=normalizeSandboxWebhook({method:"processed_packages",data:[{order_id:ORDER,awb:AWB,date:RECEIVED},{order_id:"FTRS-SBX-7057506595",awb:"MOCK-2",date:RECEIVED},{order_id:"LIVE-1",awb:"X"}]},RECEIVED);
 assert.equal(rows.length,2);
});
test("uses event-specific timestamp before date/received time",()=>{
 const row=normalizeSandboxWebhook({method:"finished_packages",data:[{order_id:ORDER,awb:AWB,date:"2026-12-12T13:00:00Z",finished_at:"2026-12-12T15:00:00Z"}]},RECEIVED)[0];
 assert.equal(row.created_at,"2026-12-12T15:00:00Z"); assert.equal(row.event_time,"2026-12-12T15:00:00Z");
});
test("deduplicates callback retries independent of receive time",()=>{
 const row=normalizeSandboxWebhook({method:"shipped_packages",data:[{order_id:ORDER,awb:AWB,shipped_at:"2026-12-12T14:00:00Z"}]},RECEIVED)[0];
 assert.equal(dedupeWebhookRows([row,{...row,received_at:"2026-12-12T17:00:00Z"}]).length,1);
});
test("deduplicates retries when provider omits an event timestamp",()=>{
 const row=normalizeSandboxWebhook({method:"processed_packages",data:[{order_id:ORDER,awb:AWB}]},RECEIVED)[0];
 const retry={...row,created_at:"2026-12-12T17:00:00.000Z",received_at:"2026-12-12T17:00:00.000Z"};
 assert.equal(row.event_time,null);
 assert.equal(dedupeWebhookRows([row,retry]).length,1);
});
test("does not collapse problem updates whose reason changes",()=>{
 const a=normalizeSandboxWebhook({method:"problem_packages",data:[{order_id:ORDER,awb:AWB,date:RECEIVED,reason:"alamat tidak jelas"}]},RECEIVED)[0];
 assert.equal(dedupeWebhookRows([a,{...a,reason:"penerima tidak ada"}]).length,2);
});
test("prefers a terminal event over shipped when timestamps tie",()=>{
 const shipped=normalizeSandboxWebhook({method:"shipped_packages",data:[{order_id:ORDER,awb:AWB,shipped_at:RECEIVED}]},RECEIVED)[0];
 const finished=normalizeSandboxWebhook({method:"finished_packages",data:[{order_id:ORDER,awb:AWB,finished_at:RECEIVED}]},RECEIVED)[0];
 assert.equal(selectLatestWebhookRow([shipped,finished]).method,"finished_packages");
 assert.equal(selectLatestWebhookRow([shipped,finished]).status_code,300);
});
test("chooses a later event timestamp before method precedence",()=>{
 const shipped=normalizeSandboxWebhook({method:"shipped_packages",data:[{order_id:ORDER,awb:AWB,shipped_at:"2026-12-12T15:00:00Z"}]},RECEIVED)[0];
 const finished=normalizeSandboxWebhook({method:"finished_packages",data:[{order_id:ORDER,awb:AWB,finished_at:"2026-12-12T14:00:00Z"}]},RECEIVED)[0];
 assert.equal(selectLatestWebhookRow([finished,shipped]).method,"shipped_packages");
});

test("chooses the earliest unexpired schedule and ignores holidays or expired slots",()=>{
 const slots=[
  {clock:"2026-12-12 09:00:00",expired:90,libur:false},
  {clock:"2026-12-13 11:00:00",expired:200,libur:false},
  {clock:"2026-12-13 10:00:00",expired:300,libur:false},
  {clock:"2026-12-13 08:00:00",expired:250,libur:true},
  {clock:"",expired:400,libur:false}
 ];
 assert.equal(chooseActiveSchedule(slots,100).clock,"2026-12-13 10:00:00");
 assert.equal(chooseActiveSchedule([{clock:"2026-12-12 09:00:00",expired:90,libur:false}],100),null);
 assert.equal(chooseActiveSchedule(slots,100,"2026-12-13 11:00:00").clock,"2026-12-13 11:00:00");
 assert.equal(chooseActiveSchedule(slots,100,"2026-12-13 08:00:00"),null);
 assert.equal(chooseActiveSchedule(slots,100,"2026-12-12 09:00:00"),null);
});

test("uses KiriminAja official express pickup endpoint and supported package type",()=>{
 assert.equal(REQUEST_PICKUP_PATH,"/api/mitra/v6.2/request_pickup");
 assert.equal(SUPPORTED_PACKAGE_TYPE_ID,1);
});

test("blocks a service that mandates insurance when the admin explicitly selected no insurance",()=>{
 const rate={force_insurance:true,use_insurance:true,insurance:300};
 assert.equal(resolveInsuranceAmount(rate,false),null);
 assert.equal(resolveInsuranceAmount(rate,true),300);
});
test("does not add optional insurance when it is not selected",()=>{
 assert.equal(resolveInsuranceAmount({force_insurance:false,insurance:300},false),0);
});
test("does not guess a missing amount for mandatory insurance",()=>{
 assert.equal(resolveInsuranceAmount({force_insurance:true,insurance:0},false),null);
});

test("builds request_pickup payload with sender and destination subdistrict IDs while omitting unsupported destination coordinates",()=>{
 const payload=buildSandboxRequestPickupPayload({
  sender:{address:"Jl. Uji nomor 1",phone:"081234567890",name:"FTRS Sandbox",zipcode:"55584",kecamatan_id:5789,kelurahan_id:31561,latitude:0,longitude:0},
  packageData:{order_id:"FTRS-SBX-1234567890",destination_kelurahan_id:31561,package_type_id:1,cod:0,drop:true},
  schedule:"2026-12-13 08:00:00"
 });
 assert.equal(payload.platform_name,"mitra");
 assert.equal(payload.schedule,"2026-12-13 08:00:00");
 assert.equal(payload.packages[0].drop,true);
 assert.equal(payload.kelurahan_id,31561);
 assert.equal(payload.latitude,undefined);
 assert.equal(payload.longitude,undefined);
 assert.equal(payload.packages[0].destination_kelurahan_id,31561);
 assert.equal(payload.packages[0].destination_latitude,undefined);
 assert.equal(payload.packages[0].destination_longitude,undefined);
 assert.deepEqual(payload.packages[0],{order_id:"FTRS-SBX-1234567890",destination_kelurahan_id:31561,package_type_id:1,cod:0,drop:true});
});
test("leaves Non-COD payment selection to the manual get_payment trigger, never KA Credit",()=>{
 const payload=buildSandboxRequestPickupPayload({
  sender:{address:"Jl. Uji nomor 1",phone:"081234567890",name:"FTRS Sandbox",zipcode:"55584",kecamatan_id:5789},
  packageData:{order_id:"FTRS-SBX-1234567890",cod:0,item_value:149900,shipping_cost:6000},
  schedule:"2026-12-14 08:00:00"
 });
 assert.equal(payload.packages[0].cod,0);
 assert.equal(payload.payment_method,undefined);
 assert.equal(payload.pin,undefined);
});
test("omits optional package items for the J&T compatibility experiment",()=>{
 const payload=buildSandboxRequestPickupPayload({
  sender:{address:"Jl. Uji nomor 1",phone:"081234567890",name:"FTRS Sandbox",zipcode:"55584",kecamatan_id:5789},
  packageData:{order_id:"FTRS-SBX-1234567890",item_name:"Paket Uji",item_value:149900,items:[{name:"Paket Uji",price:149900,qty:1}]},
  schedule:"2026-12-14 08:00:00",
  omitItems:true
 });
 assert.equal(payload.packages[0].item_name,"Paket Uji");
 assert.equal(payload.packages[0].item_value,149900);
 assert.equal(Object.hasOwn(payload.packages[0],"items"),false);
});
test("adds KA Credit Sandbox payment fields only when explicitly supplied and never alters package data",()=>{
 const payload=buildSandboxRequestPickupPayload({
  sender:{address:"Jl. Uji nomor 1",phone:"081234567890",name:"FTRS Sandbox",zipcode:"55584",kecamatan_id:5789},
  packageData:{order_id:"FTRS-SBX-1234567890",cod:0,item_value:149900},
  schedule:"2026-12-14 08:00:00",paymentMethod:"credit",paymentPin:"test-pin"
 });
 assert.equal(payload.payment_method,"credit");
 assert.equal(payload.pin,"test-pin");
 assert.equal(payload.packages[0].cod,0);
 const noPayment=buildSandboxRequestPickupPayload({sender:{},packageData:{order_id:"FTRS-SBX-1234567890"},schedule:"2026-12-14 08:00:00"});
 assert.equal(Object.hasOwn(noPayment,"payment_method"),false);
 assert.equal(Object.hasOwn(noPayment,"pin"),false);
});

test("includes sender coordinates only when both are real non-zero coordinates",()=>{
 const payload=buildSandboxRequestPickupPayload({
  sender:{address:"Jl. Uji nomor 1",phone:"081234567890",name:"FTRS Sandbox",zipcode:"55584",kecamatan_id:5789,kelurahan_id:31561,latitude:-7.68,longitude:110.44},
  packageData:{order_id:"FTRS-SBX-1234567890"},
  schedule:"2026-12-13 08:00:00"
 });
 assert.equal(payload.latitude,-7.68);
 assert.equal(payload.longitude,110.44);
});


test("filters request_pickup payload to fields declared by official SDK models",()=>{
 const payload=buildSandboxRequestPickupPayload({
  sender:{address:"Jl. Uji nomor 1",phone:"081234567890",name:"FTRS Sandbox",zipcode:"55584",kecamatan_id:5789,kelurahan_id:31561,latitude:-7.68,longitude:110.44},
  packageData:{order_id:"FTRS-SBX-1234567890",destination_name:"Penerima",destination_phone:"081234567890",destination_address:"Jl. Tujuan nomor 12",destination_kecamatan_id:5789,destination_kelurahan_id:31561,destination_zipcode:"55584",weight:500,width:34,length:29,height:3,qty:1,item_value:149900,shipping_cost:7000,service:"jnt",service_type:"EZ",insurance_amount:300,cod:0,package_type_id:1,item_name:"Paket Uji",drop:true,note:"FTRS Sandbox Experiment",items:[{name:"Paket Uji",price:149900,qty:1,weight:500,width:34,length:29,height:3,metadata:{sku:"FTRS-SANDBOX",variant_label:"Test"},unexpected:"ignored"}],unexpected:"ignored"},
  schedule:"2026-12-13 08:00:00"
 });
 assert.equal(payload.kelurahan_id,31561);
 assert.equal(payload.packages[0].destination_kelurahan_id,31561);
 assert.equal(payload.packages[0].unexpected,undefined);
 assert.equal(payload.packages[0].items[0].unexpected,undefined);
 assert.equal(payload.packages[0].drop,true);
 assert.equal(payload.packages[0].items[0].metadata.sku,"FTRS-SANDBOX");
 assert.equal(payload.packages[0].destination_kecamatan_id,5789);
});
