async function ftrsAdmin(request){const h=request.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return false;const token=h.slice(7);if(token.length<100||token.length>5000)return false;try{const parts=token.split(".");if(parts.length!==3)return false;const decode=s=>JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0))));const header=decode(parts[0]);const claims=decode(parts[1]);if(header.alg!=="RS256"||!header.kid)return false;const now=Math.floor(Date.now()/1000);if(claims.aud!=="fvcktherules-store"||claims.iss!=="https://securetoken.google.com/fvcktherules-store"||claims.email!=="diasadhityap@gmail.com"||(claims.email_verified!==true&&claims.email_verified!=="true")||!claims.sub||claims.exp<=now||claims.iat>now+60)return false;const kr=await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");if(!kr.ok)return false;const jwks=await kr.json();const jwk=(jwks.keys||[]).find(k=>k.kid===header.kid);if(!jwk)return false;const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);const enc=new TextEncoder();const sig=Uint8Array.from(atob(parts[2].replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(parts[2].length/4)*4,"=")),c=>c.charCodeAt(0));return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,sig,enc.encode(parts[0]+"."+parts[1]))}catch{return false}}
const headers = {"Content-Type":"application/json; charset=utf-8","Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Cache-Control":"no-store"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const bodyOf=async req=>{try{return await req.json()}catch{return null}};
export const REQUEST_PICKUP_PATH="/api/mitra/v6.2/request_pickup";
export const SUPPORTED_PACKAGE_TYPE_ID=1;
const PICKUP_PACKAGE_FIELDS=["order_id","destination_name","destination_phone","destination_address","destination_kecamatan_id","destination_kelurahan_id","destination_zipcode","weight","width","length","qty","height","item_value","shipping_cost","service","insurance_amount","service_type","cod","package_type_id","item_name","drop","note","items"];
function sanitizePickupPackage(pkg) {
  const clean={};
  for(const key of PICKUP_PACKAGE_FIELDS)if(pkg?.[key]!==undefined)clean[key]=pkg[key];
  if(Array.isArray(clean.items))clean.items=clean.items.map(item=>{
    const row={};
    for(const key of ["name","price","qty","weight","width","length","height"])if(item?.[key]!==undefined)row[key]=item[key];
    if(item?.metadata&&typeof item.metadata==="object"){
      row.metadata={};
      for(const key of ["sku","variant_label"])if(item.metadata[key]!==undefined)row.metadata[key]=item.metadata[key];
    }
    return row;
  });
  return clean;
}
export function buildSandboxRequestPickupPayload({sender,packageData,schedule,omitItems=false,paymentMethod="",paymentPin=""}) {
  const payload={
    address:String(sender.address||"").trim().slice(0,200),
    phone:String(sender.phone||"").replace(/[^0-9]/g,""),
    name:String(sender.name||"").trim().slice(0,50),
    zipcode:String(sender.zipcode||"").slice(0,5),
    kecamatan_id:Number(sender.kecamatan_id),
    packages:[sanitizePickupPackage(packageData)],
    schedule:String(schedule||""),
    platform_name:"mitra"
  };
  if(paymentMethod)payload.payment_method=String(paymentMethod);
  if(paymentPin)payload.pin=String(paymentPin);
  if(omitItems)delete payload.packages[0].items;
  const senderKelurahan=Number(sender.kelurahan_id);
  if(Number.isInteger(senderKelurahan)&&senderKelurahan>0)payload.kelurahan_id=senderKelurahan;
  const latitude=Number(sender.latitude),longitude=Number(sender.longitude);
  if(Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude!==0&&longitude!==0){
    payload.latitude=latitude;
    payload.longitude=longitude;
  }
  return payload;
}
export function resolveInsuranceAmount(rate, requested=false) {
  const forced=rate?.force_insurance===true||rate?.force_insurance===1||String(rate?.force_insurance).toLowerCase()==="true";
  // Never silently override the admin's explicit opt-out. A mandatory-insurance
  // service must be rejected unless the admin deliberately enables insurance.
  if(!requested)return forced?null:0;
  const amount=Number(rate?.insurance);
  return Number.isFinite(amount)&&amount>0?Math.round(amount):null;
}
const baseOf=env=>env.KIRIMINAJA_ENV==="production"?"https://client.kiriminaja.com":"https://tdev.kiriminaja.com";
const upstream=async(env,path,payload,method="POST")=>{const init={method,headers:{"Authorization":"Bearer "+env.KIRIMINAJA_API_KEY,"Accept":"application/json"}};if(payload!==undefined){init.headers["Content-Type"]="application/json";init.body=JSON.stringify(payload)}const res=await fetch(baseOf(env)+path,init);const raw=await res.text();return new Response(raw,{status:res.status,headers:{"Content-Type":res.headers.get("Content-Type")||"application/json; charset=utf-8","Access-Control-Allow-Origin":"*","Cache-Control":"no-store"}})};
export const WEBHOOK_STATUS = Object.freeze({
  processed_packages:"AWB diterbitkan",
  shipped_packages:"Paket dijemput / diserahkan ke ekspedisi",
  canceled_packages:"Pengiriman dibatalkan",
  finished_packages:"Paket diterima penerima",
  returned_packages:"Paket dalam proses retur",
  problem_packages:"Masalah pengiriman",
  return_finished_packages:"Retur selesai (event legacy)"
});
export const WEBHOOK_CODES = Object.freeze({
  processed_packages:105,
  shipped_packages:200,
  canceled_packages:900,
  finished_packages:300,
  returned_packages:400,
  problem_packages:500,
  return_finished_packages:400
});
const WEBHOOK_RANK = Object.freeze({
  processed_packages:1,
  shipped_packages:2,
  problem_packages:3,
  finished_packages:4,
  returned_packages:5,
  return_finished_packages:5,
  canceled_packages:6
});
const toTime = value => {
  const parsed = Date.parse(String(value||""));
  return Number.isFinite(parsed) ? parsed : 0;
};

export function chooseActiveSchedule(schedules, nowSeconds = Math.floor(Date.now()/1000), requestedClock = "") {
  const now = Number(nowSeconds), requested = String(requestedClock||"").trim();
  const active = (Array.isArray(schedules) ? schedules : [])
    .filter(slot => slot
      && !["true","1"].includes(String(slot.libur).toLowerCase())
      && Number(slot.expired) > now
      && String(slot.clock || "").trim().length >= 10);
  if (requested) return active.find(slot => String(slot.clock).trim() === requested) || null;
  return active.sort((a,b) => String(a.clock).trim().localeCompare(String(b.clock).trim()) || Number(a.expired) - Number(b.expired))[0] || null;
}
export function webhookRowSignature(row) {
  return [
    String(row?.order_id||""),
    String(row?.method||""),
    String(row?.awb||""),
    String(row?.event_time===null?"":(row?.event_time||row?.created_at||"")),
    String(row?.reason||""),
    String(row?.sorting_code||"")
  ].join("|");
}
export function dedupeWebhookRows(rows) {
  const map=new Map();
  for(const row of (Array.isArray(rows)?rows:[])) {
    const key=webhookRowSignature(row);
    if(!map.has(key))map.set(key,row);
  }
  return [...map.values()];
}
export function compareWebhookRows(a,b) {
  const timeDiff=toTime(a?.event_time||a?.created_at)-toTime(b?.event_time||b?.created_at);
  if(timeDiff!==0)return timeDiff;
  return (WEBHOOK_RANK[a?.method]||0)-(WEBHOOK_RANK[b?.method]||0);
}
export function selectLatestWebhookRow(rows) {
  return dedupeWebhookRows(rows).sort(compareWebhookRows).at(-1)||null;
}
export function normalizeSandboxWebhook(event, receivedAt) {
  const method=String(event?.method||"").trim().toLowerCase();
  if(!WEBHOOK_STATUS[method])return [];
  const data=Array.isArray(event?.data)?event.data:(event?.data?[event.data]:[]);
  const packages=Array.isArray(event?.packages)?event.packages:[];
  return data.filter(Boolean).map(item=>{
    const orderId=String(item.order_id||"").trim();
    if(!/^FTRS-SBX-[A-Za-z0-9_-]{4,24}$/.test(orderId))return null;
    const awb=String(item.awb||"").trim();
    const pkg=packages.find(p=>String(p?.order_id||"").trim()===orderId&&(!awb||String(p?.awb||"").trim()===awb))||{};
    const eventTime=String(
      method==="shipped_packages"?(item.shipped_at||item.date||""):
      method==="finished_packages"?(item.finished_at||item.date||""):
      method==="returned_packages"?(item.returned_at||item.date||""):
      method==="canceled_packages"?(item.rejected_at||item.date||""):
      (item.date||item.rejected_at||"")
    ).trim();
    return {
      order_id:orderId,
      awb,
      method,
      status:WEBHOOK_STATUS[method],
      status_code:WEBHOOK_CODES[method]??item.status_code??pkg.status??null,
      reason:String(item.reason||""),
      sorting_code:item.sorting_code??null,
      event_time:eventTime||null,
      created_at:eventTime||receivedAt,
      source:"webhook",
      received_at:receivedAt
    };
  }).filter(Boolean);
}
export default {async fetch(request,env){const url=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers});if(url.pathname==="/health"&&request.method==="GET")return reply({ok:true,service:"FTRS KiriminAja",worker:"ready",environment:env.KIRIMINAJA_ENV||"sandbox",apiKeyConfigured:!!env.KIRIMINAJA_API_KEY,webhookSecretConfigured:!!env.KIRIMINAJA_WEBHOOK_SECRET,webhookAuthReady:!!(env.KIRIMINAJA_WEBHOOK_SECRET||env.KIRIMINAJA_API_KEY),storageConfigured:!!env.EVENTS});if(!env.KIRIMINAJA_API_KEY&&["/api/addresses","/api/pricing","/api/tracking","/api/order","/api/order/auto","/api/sandbox/create","/api/sandbox/payment","/api/sandbox/credit-balance","/api/schedules","/api/districts","/api/subdistricts","/api/couriers","/api/courier-groups","/api/courier-services"].includes(url.pathname))return reply({ok:false,error:"Sandbox API key belum dipasang."},503);
if(url.pathname==="/api/addresses"&&request.method==="GET"){const search=String(url.searchParams.get("search")||"").trim();if(search.length<3||search.length>120)return reply({ok:false,error:"search wajib 3–120 karakter."},400);const res=await fetch(baseOf(env)+"/api/mitra/v6.1/addresses?search="+encodeURIComponent(search),{method:"GET",headers:{"Authorization":"Bearer "+env.KIRIMINAJA_API_KEY,"Accept":"application/json"}});const raw=await res.text();return new Response(raw,{status:res.status,headers:{"Content-Type":res.headers.get("Content-Type")||"application/json; charset=utf-8","Access-Control-Allow-Origin":"*","Cache-Control":"no-store"}})}
if(url.pathname==="/api/couriers"&&request.method==="POST")return upstream(env,"/api/mitra/couriers");
if(url.pathname==="/api/courier-groups"&&request.method==="POST")return upstream(env,"/api/mitra/couriers_group");
if(url.pathname==="/api/courier-services"&&request.method==="POST"){const b=await bodyOf(request);const courier=String(b?.courier_code||"").trim().toLowerCase();if(!/^[a-z0-9_-]{2,30}$/.test(courier))return reply({ok:false,error:"courier_code wajib valid, contoh jnt."},400);const cacheKey="courier-services:"+String(env.KIRIMINAJA_ENV||"sandbox")+":"+courier;const cooldownKey=cacheKey+":429-cooldown";if(env.EVENTS){const cooldown=await env.EVENTS.get(cooldownKey);if(cooldown)return new Response(JSON.stringify({status:false,title:"Jeda permintaan aktif",text:"KiriminAja sebelumnya membalas 429. Tunggu sekitar 60 detik sebelum mencoba lagi.",endpoint:"courier_services",rc:"429",cooldown:true}),{status:429,headers:{...headers,"Retry-After":"60","X-FTRS-RateLimit":"COOLDOWN"}});const cached=await env.EVENTS.get(cacheKey);if(cached){return new Response(cached,{status:200,headers:{...headers,"X-FTRS-Cache":"HIT"}})}}const res=await upstream(env,"/api/mitra/courier_services",{courier_code:courier});const raw=await res.text();if(res.status===429&&env.EVENTS){await env.EVENTS.put(cooldownKey,"1",{expirationTtl:60});}if(res.ok&&env.EVENTS){try{const parsed=JSON.parse(raw);if(parsed&&parsed.status!==false)await env.EVENTS.put(cacheKey,raw,{expirationTtl:21600})}catch{}}return new Response(raw,{status:res.status,headers:{"Content-Type":"application/json; charset=utf-8","Access-Control-Allow-Origin":"*","Cache-Control":"no-store","X-FTRS-Cache":"MISS"}})}
if(url.pathname==="/api/pricing"&&request.method==="POST"){const b=await bodyOf(request);if(!b||!Number.isInteger(Number(b.origin))||!Number.isInteger(Number(b.destination))||!(Number(b.weight)>0)||!(Number(b.item_value)>=0))return reply({ok:false,error:"origin, destination, weight (gram), dan item_value wajib valid."},400);const payload={origin:Number(b.origin),destination:Number(b.destination),weight:Number(b.weight),item_value:Number(b.item_value),courier:Array.isArray(b.courier)?b.courier:[],width:Number(b.width)||0,height:Number(b.height)||0,length:Number(b.length)||0,insurance:b.insurance?1:0};if(Number(b.subdistrict_origin)>0)payload.subdistrict_origin=Number(b.subdistrict_origin);if(Number(b.subdistrict_destination)>0)payload.subdistrict_destination=Number(b.subdistrict_destination);return upstream(env,"/api/mitra/v6.1/shipping_price",payload)}
if(url.pathname==="/api/tracking"&&request.method==="POST"){const b=await bodyOf(request);const orderId=String(b?.order_id||"").trim();if(!orderId||orderId.length>20)return reply({ok:false,error:"order_id wajib diisi (maksimal 20 karakter)."},400);return upstream(env,"/api/mitra/tracking",{order_id:orderId})}


if(url.pathname==="/api/schedules"&&request.method==="POST"){
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  return upstream(env,"/api/mitra/v2/schedules");
}
if(url.pathname==="/api/districts"&&request.method==="POST"){
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  const b=await bodyOf(request),id=Number(b?.kabupaten_id);
  if(!Number.isInteger(id)||id<1)return reply({ok:false,error:"kabupaten_id tidak valid."},400);
  return upstream(env,"/api/mitra/kecamatan",{kabupaten_id:id});
}
if(url.pathname==="/api/subdistricts"&&request.method==="POST"){
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  const b=await bodyOf(request),id=Number(b?.kecamatan_id);
  if(!Number.isInteger(id)||id<1)return reply({ok:false,error:"kecamatan_id tidak valid."},400);
  return upstream(env,"/api/mitra/kelurahan",{kecamatan_id:id});
}
if(url.pathname==="/api/sandbox/track"&&request.method==="POST"){
  if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Tracking eksperimen dikunci di Sandbox."},403);
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  const b=await bodyOf(request),orderId=String(b?.order_id||"").trim();
  if(!/^FTRS-SBX-[A-Za-z0-9_-]{4,24}$/.test(orderId))return reply({ok:false,error:"Order ID eksperimen tidak valid."},400);
  const upstreamResponse=await upstream(env,"/api/mitra/tracking",{order_id:orderId});
  const raw=await upstreamResponse.text();
  let payload;
  try{payload=JSON.parse(raw)}catch{return new Response(raw,{status:upstreamResponse.status,headers:{...headers,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}})}
  if(!upstreamResponse.ok)return reply(payload,upstreamResponse.status);
  const webhookRows=env.EVENTS?await env.EVENTS.get("sandbox:timeline:"+orderId,"json")||[]:[];
  const apiRows=Array.isArray(payload.histories)?payload.histories:(Array.isArray(payload.data?.histories)?payload.data.histories:[]);
  const webhookHistory=dedupeWebhookRows((Array.isArray(webhookRows)?webhookRows:[]).map(row=>({
    ...row,
    status:WEBHOOK_STATUS[row.method]||row.status,
    status_code:WEBHOOK_CODES[row.method]??row.status_code,
    event_time:row.event_time||row.created_at||null,
    source:"webhook"
  }))).sort(compareWebhookRows);
  const merged=[...apiRows.map(row=>({...row,source:row.source||"tracking_api"})),...webhookHistory];
  const signature=row=>[row.method||"",row.status||"",row.status_code??"",row.created_at||"",row.awb||"",row.source||""].join("|");
  payload.histories=merged.filter((row,index,all)=>all.findIndex(other=>signature(other)===signature(row))===index)
    .sort((a,b)=>toTime(a.event_time||a.created_at)-toTime(b.event_time||b.created_at)||compareWebhookRows(a,b));
  payload.webhook_histories=webhookHistory;
  payload.webhook_latest=selectLatestWebhookRow(webhookHistory);
  return reply(payload,upstreamResponse.status);
}
if(url.pathname==="/api/sandbox/print-awb"&&request.method==="POST"){if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Cetak label eksperimen dikunci di Sandbox."},403);if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);const b=await bodyOf(request),awb=String(b?.awb||"").trim();if(!awb||awb.length>80)return reply({ok:false,error:"AWB valid wajib diisi."},400);return upstream(env,"/api/mitra/v6.1/awb/print",{awb:[awb]});}
if(url.pathname==="/api/sandbox/credit-balance"&&request.method==="POST"){
  if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Pemeriksaan saldo Sandbox dikunci saat Worker berada di Production."},403);
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  return upstream(env,"/api/mitra/v6.2/credit/balance",undefined,"GET");
}
if(url.pathname==="/api/sandbox/payment"&&request.method==="POST"){
  if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Pemeriksaan pembayaran eksperimen dikunci saat Worker berada di Production."},403);
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  const b=await bodyOf(request),paymentId=String(b?.payment_id||"").trim();
  if(!paymentId||paymentId.length>120)return reply({ok:false,error:"payment_id / pickup_number wajib diisi."},400);
  return upstream(env,"/api/mitra/v2/get_payment",{payment_id:paymentId});
}
if(url.pathname==="/api/sandbox/create"&&request.method==="POST"){
  if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Fitur Sandbox dikunci saat Worker berada di Production."},403);
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  const b=await bodyOf(request),sender=b?.sender||{},recipient=b?.recipient||{},pkg=b?.package||{};
  const num=v=>{const n=Number(v);return Number.isFinite(n)?n:0};
  const code=String(b?.courier_code||"").trim().toLowerCase(),type=String(b?.service_type||"").trim();
  const method=String(b?.method||"pickup").toLowerCase(),payment=String(b?.payment_mode||"non_cod").toLowerCase();
  const orderId=String(b?.order_id||"").trim();
  const requiredPhone=v=>/^08[0-9]{8,12}$/.test(String(v||"").replace(/[^0-9]/g,""));
  const senderDistrict=num(sender.kecamatan_id),senderVillage=num(sender.kelurahan_id);
  const destDistrict=num(recipient.district_id),destVillage=num(recipient.subdistrict_id);
  const itemValue=Math.round(num(pkg.item_value)),weight=Math.round(num(pkg.weight));
  const width=Math.round(num(pkg.width)),length=Math.round(num(pkg.length)),height=Math.round(num(pkg.height));
  const qty=Math.max(1,Math.round(num(pkg.qty)||1));
  const insurance=Boolean(b?.insurance)?1:0;
  if(payment==="credit"&&(!/^\d{6}$/.test(String(env.KIRIMINAJA_SANDBOX_PAYMENT_PIN||""))))return reply({ok:false,step:"payment_config",error:"PIN KA Credit Sandbox harus berupa secret enam digit."},503);
  if(!/^FTRS-SBX-[A-Za-z0-9_-]{4,24}$/.test(orderId)||orderId.length>36)return reply({ok:false,error:"ID eksperimen tidak valid."},400);
  if(!/^[a-z0-9_-]{2,30}$/.test(code)||!type)return reply({ok:false,error:"Pilih kurir dan service_type dari hasil pricing."},400);
  if(!["pickup","dropoff"].includes(method)||!["cod","non_cod","credit"].includes(payment))return reply({ok:false,error:"Metode pengiriman atau pembayaran tidak valid."},400);
  if(!sender.name||!sender.address||!requiredPhone(sender.phone)||!senderDistrict||!senderVillage||!String(sender.zipcode||"").match(/^\d{5}$/))return reply({ok:false,error:"Data pengirim belum lengkap atau nomor HP pengirim tidak valid."},400);
  if(!recipient.name||!recipient.address||!requiredPhone(recipient.phone)||!destDistrict||!destVillage||!String(recipient.zipcode||"").match(/^\d{5}$/))return reply({ok:false,error:"Data penerima belum lengkap atau nomor HP penerima tidak valid."},400);
  if(itemValue<1000||weight<1||width<1||length<1||height<1)return reply({ok:false,error:"Nilai barang, berat, dan dimensi harus lebih dari nol."},400);
  const idemKey="sandbox-shipment:"+orderId;
  if(env.EVENTS){const previous=await env.EVENTS.get(idemKey);if(previous)return reply({ok:false,error:"ID eksperimen ini sudah pernah dikirim. Gunakan ID eksperimen baru agar tidak membuat shipment ganda.",existing:JSON.parse(previous)},409);}
  const parse=async res=>{const text=await res.text();let data;try{data=JSON.parse(text)}catch{data={raw:text}}return {ok:res.ok,status:res.status,data}};
  const pricingPayload={origin:senderDistrict,subdistrict_origin:senderVillage,destination:destDistrict,subdistrict_destination:destVillage,weight,item_value:itemValue,width,height,length,insurance,courier:[code]};
  const priceResponse=await upstream(env,"/api/mitra/v6.1/shipping_price",pricingPayload);
  const priceCall=await parse(priceResponse);
  if(!priceCall.ok||priceCall.data?.status===false)return reply({ok:false,step:"pricing",error:"Gagal menghitung ulang tarif sebelum create.",detail:priceCall.data},502);
  const list=Array.isArray(priceCall.data?.results)?priceCall.data.results:[];
  const rate=list.find(x=>String(x.service||"").toLowerCase()===code&&String(x.service_type||"")===type&&num(x.cost)>0);
  if(!rate)return reply({ok:false,step:"pricing",error:"Layanan yang dipilih sudah tidak ada pada hasil pricing terbaru. Jalankan cek tarif lagi.",diagnostic:{request:pricingPayload,available:list.map(x=>({service:x.service,service_name:x.service_name,service_type:x.service_type,cost:x.cost,cod:x.cod,drop:x.drop}))}},409);
  const codSupported=rate.cod===true||rate.cod===1||String(rate.cod).toLowerCase()==="true";
  if(payment==="cod"&&!codSupported)return reply({ok:false,step:"cod",error:"Layanan terpilih tidak mendukung COD. Ganti layanan atau ubah pembayaran ke Non-COD.",detail:rate},409);
  if(method==="dropoff"&&!(rate.drop===true||rate.drop===1||String(rate.drop).toLowerCase()==="true"))return reply({ok:false,step:"dropoff",error:"Pricing tidak menandai layanan ini mendukung drop-off.",detail:rate},409);
  const shippingCost=Math.round(num(rate.cost));
  const insuranceAmount=resolveInsuranceAmount(rate,insurance===1);
  if(insuranceAmount===null)return reply({ok:false,step:"insurance",error:insurance===1?"Layanan meminta asuransi tetapi nominal dari pricing tidak valid. Shipment tidak dibuat.":"Layanan ini mewajibkan asuransi, sedangkan pilihan asuransi kamu Nonaktif. Pilih layanan lain atau aktifkan asuransi secara manual; shipment tidak dibuat dan tidak ada biaya asuransi yang ditambahkan.",detail:{requested_insurance:insurance===1,force_insurance:rate.force_insurance,use_insurance:rate.use_insurance,insurance:rate.insurance,service:rate.service,service_type:rate.service_type}},409);
  const codFee=payment==="cod"?Math.round(num(rate.setting?.cod_fee_amount??rate.cod_fee_amount)):0;
  if(payment==="cod"&&codFee<=0)return reply({ok:false,step:"cod",error:"Biaya COD tidak diberikan oleh response pricing. Shipment dibatalkan, nominal tidak ditebak.",detail:rate},409);
  const cod=payment==="cod"?itemValue+shippingCost+insuranceAmount+codFee:0;
  // KiriminAja request_pickup requires a top-level schedule for BOTH pickup
  // and drop-off shipments. The package-level drop flag controls drop-off mode.
  if(payment==="credit"){
    const balanceResponse=await upstream(env,"/api/mitra/v6.2/credit/balance",undefined,"GET");
    const balanceCall=await parse(balanceResponse);
    const balance=num(balanceCall.data?.results?.balance??balanceCall.data?.data?.balance??balanceCall.data?.balance);
    if(!balanceCall.ok||balanceCall.data?.status===false)return reply({ok:false,step:"credit_balance",error:"Gagal memeriksa saldo KA Credit; shipment tidak dibuat.",detail:balanceCall.data},502);
    const requiredCredit=shippingCost+insuranceAmount;
    if(!Number.isFinite(balance)||balance<requiredCredit)return reply({ok:false,step:"credit_balance",error:"Saldo KA Credit tidak cukup untuk ongkir dan asuransi. Shipment tidak dibuat.",detail:{balance:Number.isFinite(balance)?balance:null,required:requiredCredit,shipping_cost:shippingCost,insurance_amount:insuranceAmount}},409);
  }
  const scheduleResponse=await upstream(env,"/api/mitra/v2/schedules");
  const scheduleCall=await parse(scheduleResponse);
  if(!scheduleCall.ok||scheduleCall.data?.status===false)return reply({ok:false,step:"schedule",error:"Gagal mengambil jadwal pengiriman dari KiriminAja.",detail:scheduleCall.data},502);
  const requestedSchedule=String(b?.schedule||"").trim();
   const chosen=chooseActiveSchedule(scheduleCall.data?.schedules,Math.floor(Date.now()/1000),requestedSchedule);
  if(!chosen)return reply({ok:false,step:"schedule",error:requestedSchedule?"Jadwal yang dipilih sudah tidak tersedia atau kedaluwarsa. Muat ulang jadwal dan pilih slot aktif.":"Tidak ada jadwal pengiriman aktif dari KiriminAja.",detail:{requested_schedule:requestedSchedule||null,schedules:scheduleCall.data?.schedules||[]}},409);
  const schedule=String(chosen.clock).trim();
  const packageData={order_id:orderId,destination_name:String(recipient.name).trim().slice(0,50),destination_phone:String(recipient.phone).replace(/[^0-9]/g,""),destination_address:String(recipient.address).trim().slice(0,200),destination_kecamatan_id:destDistrict,destination_kelurahan_id:destVillage,destination_zipcode:String(recipient.zipcode),weight,width,height,length,qty,item_value:itemValue,shipping_cost:shippingCost,service:code,service_type:type,insurance_amount:insuranceAmount,cod,package_type_id:SUPPORTED_PACKAGE_TYPE_ID,item_name:String(pkg.item_name||"Paket Uji FTRS").trim().slice(0,255),drop:method==="dropoff",note:"FTRS Sandbox Experiment"};
  packageData.items=[{name:packageData.item_name,price:itemValue,qty,weight,width,height,length,metadata:{sku:"FTRS-SANDBOX",variant_label:"Test"}}];
  // QRIS Non-COD tetap membuat billing; KA Credit hanya dipotong setelah admin menekan trigger create dan payload dikirim dengan payment_method=credit + PIN secret.
  const payload=buildSandboxRequestPickupPayload({sender:{...sender,kecamatan_id:senderDistrict,kelurahan_id:senderVillage},packageData,schedule,omitItems:code==="jnt",paymentMethod:payment==="credit"?"credit":"",paymentPin:payment==="credit"?String(env.KIRIMINAJA_SANDBOX_PAYMENT_PIN):""});
  const createResponse=await upstream(env,REQUEST_PICKUP_PATH,payload);
  const createCall=await parse(createResponse);
  if(!createCall.ok||createCall.data?.status===false){
    const diagnostic={
      upstream_http_status:createCall.status,
      endpoint:REQUEST_PICKUP_PATH,
      upstream_method:createCall.data?.method||null,
      upstream_text:createCall.data?.text||createCall.data?.message||null,
      pricing_quote:{service:rate.service,service_name:rate.service_name||null,service_type:rate.service_type,cost:rate.cost,insurance:rate.insurance,force_insurance:rate.force_insurance,use_insurance:rate.use_insurance,cod:rate.cod,drop:rate.drop},
      request:{
        top_level_keys:Object.keys(payload),
        schedule:payload.schedule,
        platform_name:payload.platform_name,
        sender:{name_length:payload.name.length,address_length:payload.address.length,phone_digits:payload.phone.length,zipcode_length:payload.zipcode.length,kecamatan_id:payload.kecamatan_id,kelurahan_id:payload.kelurahan_id||null,coordinates_sent:payload.latitude!==undefined&&payload.longitude!==undefined},
        package:{keys:Object.keys(packageData),sent_keys:Object.keys(payload.packages?.[0]||{}),order_id:packageData.order_id,service:packageData.service,service_type:packageData.service_type,shipping_cost:packageData.shipping_cost,item_value:packageData.item_value,weight:packageData.weight,width:packageData.width,length:packageData.length,height:packageData.height,qty:packageData.qty,insurance_amount:packageData.insurance_amount,cod:packageData.cod,package_type_id:packageData.package_type_id,drop:packageData.drop,item_name_length:packageData.item_name.length,destination_name_length:packageData.destination_name.length,destination_address_length:packageData.destination_address.length,destination_phone_digits:packageData.destination_phone.length,destination_zipcode:packageData.destination_zipcode,items_included:Object.hasOwn(payload.packages?.[0]||{},"items")}
      }
    };
    return reply({ok:false,step:"create",error:createCall.data?.text||createCall.data?.message||"KiriminAja menolak pembuatan paket.",detail:createCall.data,experiment:{order_id:orderId,courier:code,service_type:type,method,payment_mode:payment,shipping_cost:shippingCost,item_value:itemValue,cod_fee:codFee,cod,insurance_amount:insuranceAmount,schedule},diagnostic},createCall.status>=400?createCall.status:400);
  }
  const output={...createCall.data,experiment:{order_id:orderId,courier:code,service_name:rate.service_name||code,service_type:type,method,payment_mode:payment,shipping_cost:shippingCost,item_value:itemValue,cod_fee:codFee,cod,insurance_amount:insuranceAmount,schedule,quote:rate}};
  if(env.EVENTS)await env.EVENTS.put(idemKey,JSON.stringify(output),{expirationTtl:31536000});
  return reply(output,createCall.status);
}
if(url.pathname==="/api/order/auto"&&request.method==="POST"){
  if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Create Shipment otomatis hanya tersedia di Sandbox."},403);
  if(!env.KIRIMINAJA_API_KEY)return reply({ok:false,error:"Sandbox API key belum tersedia."},503);
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  const b=await bodyOf(request),r=b?.recipient||{},p=b?.package||{};
  const num=v=>{const n=Number(v);return Number.isFinite(n)?n:0};
  const id=String(b?.order_id||""),phone=String(b?.pickup_phone||"").replace(/[^0-9]/g,"");
  const courierCode=String(b?.courier_code||"jne").trim().toLowerCase();
  const requestedServiceType=String(b?.service_type||"").trim();
  const requireCod=b?.require_cod===true;
  const district=num(r.district_id),subdistrict=num(r.subdistrict_id);
  const itemValue=Math.round(num(p.item_value)),weight=Math.round(num(p.weight)),width=Math.round(num(p.width)),length=Math.round(num(p.length)),height=Math.round(num(p.height));
  const zip=String(r.zipcode||"").replace(/[^0-9]/g,"").slice(0,5);
  if(!/^FTRSUAT-[A-Za-z0-9_-]{1,12}$/.test(id)||id.length>20)return reply({ok:false,error:"Order ID UAT tidak valid."},400);
  if(!/^08[0-9]{8,12}$/.test(phone))return reply({ok:false,error:"Nomor pickup tidak valid."},400);
  if(!String(r.name||"").trim()||!/^0[0-9]{8,14}$/.test(String(r.phone||"").replace(/[^0-9]/g,""))||String(r.address||"").trim().length<10||!district||!subdistrict||zip.length!==5)return reply({ok:false,error:"Data penerima belum lengkap: perlu nama, HP, alamat, kecamatan, kelurahan, dan kode pos."},400);
  if(itemValue<1000||weight<1||width<1||length<1||height<1)return reply({ok:false,error:"Data barang, berat, atau dimensi belum valid."},400);
  const key="shipment:"+id;
  if(env.EVENTS){const exists=await env.EVENTS.get(key);if(exists)return reply({ok:false,error:"Order ID UAT ini sudah pernah diproses; mencegah resi ganda.",existing:JSON.parse(exists)},409);}
  const parse=async res=>{const raw=await res.text();let data;try{data=JSON.parse(raw)}catch{data={raw}}return {ok:res.ok,status:res.status,data}};
  const sr=await upstream(env,"/api/mitra/v2/schedules",undefined,"POST"),sc=await parse(sr);
  if(!sc.ok||sc.data?.status===false)return reply({ok:false,step:"jadwal",error:"Gagal mengambil jadwal pickup KiriminAja.",detail:sc.data},502);
  const now=Math.floor(Date.now()/1000),slots=Array.isArray(sc.data?.schedules)?sc.data.schedules:[];
  const slot=slots.filter(x=>x&&x.libur!==true&&num(x.expired)>now&&String(x.clock||"").length>=19).sort((a,b)=>num(a.expired)-num(b.expired))[0];
  if(!slot)return reply({ok:false,step:"jadwal",error:"KiriminAja tidak menyediakan jadwal pickup yang masih aktif.",detail:sc.data},409);
  if(!/^[a-z0-9_-]{2,30}$/.test(courierCode))return reply({ok:false,error:"Kode kurir pilihan tidak valid."},400);
  if(!requestedServiceType)return reply({ok:false,error:"Pilih layanan kurir dari hasil cek tarif terlebih dahulu."},400);
  const q={origin:5789,subdistrict_origin:31561,destination:district,subdistrict_destination:subdistrict,weight,item_value:itemValue,width,height,length,insurance:0,courier:[courierCode]};
  const qr=await upstream(env,"/api/mitra/v6.1/shipping_price",q),qc=await parse(qr);
  if(!qc.ok||qc.data?.status===false)return reply({ok:false,step:"tarif",error:"Gagal mengambil tarif "+courierCode.toUpperCase()+" dari KiriminAja.",detail:qc.data},502);
  const rawRates=qc.data?.results??qc.data?.data??qc.data?.datas;
  const rates=Array.isArray(rawRates)?rawRates:(rawRates&&typeof rawRates==="object"?[rawRates]:[]);
  const courierRates=rates.filter(x=>String(x.service||"").toLowerCase()===courierCode);
  const rate=courierRates.find(x=>String(x.service_type||"").trim()===requestedServiceType&&num(x.cost)>0);
  if(!rate){const available=courierRates.map(x=>({service:x.service,service_name:x.service_name,service_type:x.service_type,cost:x.cost,cod:x.cod,drop:x.drop,group:x.group}));return reply({ok:false,step:"tarif",error:"Layanan "+courierCode.toUpperCase()+" "+requestedServiceType+" sudah tidak tersedia untuk rute dan paket ini. Cek tarif kembali.",diagnostic:{request:q,selected:{courier_code:courierCode,service_type:requestedServiceType},available_services:available}},409);}
  const rateCod=rate.cod===true||rate.cod===1||String(rate.cod).toLowerCase()==="true";
  if(requireCod&&!rateCod)return reply({ok:false,step:"cod",error:"Kurir yang dipilih tidak mendukung COD. Pilih layanan dengan badge COD atau pilih kurir lain.",detail:rate},409);
  const cost=Math.round(num(rate.cost)),fee=rateCod?Math.round(num(rate.setting?.cod_fee_amount??rate.cod_fee_amount)):0;
  if(rateCod&&fee<=0)return reply({ok:false,step:"cod",error:"KiriminAja tidak memberikan nilai biaya COD pada hasil tarif. Tidak membuat shipment dengan perkiraan.",detail:rate},409);
  const insurance=resolveInsuranceAmount(rate,false);
  if(insurance===null)return reply({ok:false,step:"insurance",error:"Layanan mewajibkan asuransi tetapi pricing tidak memberikan nominal asuransi yang valid.",detail:{force_insurance:rate.force_insurance,use_insurance:rate.use_insurance,insurance:rate.insurance}},409);
  const cod=rateCod?itemValue+cost+insurance+fee:0;
  const pkg={order_id:id,destination_name:String(r.name).trim().slice(0,50),destination_phone:String(r.phone).replace(/[^0-9]/g,""),destination_address:String(r.address).trim().slice(0,255),destination_kecamatan_id:district,destination_kelurahan_id:subdistrict,destination_zipcode:zip,weight,width,length,height,qty:Math.max(1,Math.round(num(p.qty)||1)),item_value:itemValue,shipping_cost:cost,service:String(rate.service).toLowerCase(),service_type:String(rate.service_type),insurance_amount:insurance,cod,package_type_id:SUPPORTED_PACKAGE_TYPE_ID,item_name:String(p.item_name||"Produk FTRS").slice(0,255),drop:false,note:"FTRS UAT Sandbox COD"};
  if(Array.isArray(p.items)&&p.items.length)pkg.items=p.items.slice(0,20);
  if(num(r.latitude)&&num(r.longitude)){pkg.destination_latitude=num(r.latitude);pkg.destination_longitude=num(r.longitude);}
  const payload={address:"Klancingan, Widodomartani, Ngemplak, Sleman, DI Yogyakarta 55584",phone,name:"FUCK THE RULES",kecamatan_id:5789,kelurahan_id:31561,latitude:-7.6859254,longitude:110.4438384,zipcode:"55584",schedule:String(slot.clock),platform_name:"FUCK THE RULES",packages:[pkg]};
  const cr=await upstream(env,REQUEST_PICKUP_PATH,payload),cc=await parse(cr);
  if(!cc.ok||cc.data?.status===false)return reply({ok:false,step:"create",error:cc.data?.text||"KiriminAja menolak request pickup.",detail:cc.data,auto:{schedule:slot.clock,service:pkg.service,service_type:pkg.service_type,shipping_cost:cost,item_value:itemValue,cod_fee:fee,cod,package_type_id:SUPPORTED_PACKAGE_TYPE_ID}},cc.status>=400?cc.status:400);
  const out={...cc.data,auto:{schedule:slot.clock,courier_code:pkg.service,courier_name:rate.service_name||pkg.service,service:pkg.service,service_type:pkg.service_type,shipping_cost:cost,item_value:itemValue,cod_supported:rateCod,cod_fee:fee,cod,package_type_id:SUPPORTED_PACKAGE_TYPE_ID,quote:rate}};
  if(env.EVENTS)await env.EVENTS.put(key,JSON.stringify(out),{expirationTtl:31536000});
  return reply(out,cc.status);
}
if(url.pathname==="/api/order"&&request.method==="POST"){if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Create Shipment dikunci untuk Sandbox."},403);if(!env.KIRIMINAJA_API_KEY)return reply({ok:false,error:"Sandbox API key belum tersedia."},503);if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);const b=await bodyOf(request);const p=b?.payload??b;const pkgCount=Array.isArray(p?.packages)?p.packages.length:null;if(!p||typeof p!=="object"||!p.order_id||!Array.isArray(p.packages)||p.packages.length!==1){const diagnostic={bodyType:typeof b,bodyKeys:b&&typeof b==="object"?Object.keys(b):[],hasPayload:!!b?.payload,payloadType:typeof p,payloadKeys:p&&typeof p==="object"?Object.keys(p):[],hasOrderId:!!p?.order_id,packagesType:Array.isArray(p?.packages)?"array":typeof p?.packages,packagesCount:pkgCount};return reply({ok:false,error:"Struktur payload belum sesuai. DIAGNOSTIK: "+JSON.stringify(diagnostic),diagnostic},400);}const k=p.packages[0];const need=["destination_name","destination_phone","destination_address","destination_kecamatan_id","weight","width","height","length","item_value","shipping_cost","service","service_type","item_name","package_type_id"];const missing=need.filter(x=>k[x]===undefined||k[x]===null||k[x]==="");if(missing.length)return reply({ok:false,error:"Field wajib belum lengkap: "+missing.join(", ")},400);if(!p.name||!p.phone||!p.address||!Number(p.kecamatan_id)||!p.schedule||p.platform_name!=="mitra")return reply({ok:false,error:"Data pickup pengirim belum lengkap."},400);const key="shipment:"+String(p.order_id).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,80);if(env.EVENTS){const prev=await env.EVENTS.get(key);if(prev)return reply({ok:false,error:"Order ID sudah pernah dikirim; mencegah resi ganda.",existing:JSON.parse(prev)},409)}const result=await upstream(env,REQUEST_PICKUP_PATH,p);const raw=await result.clone().text();let parsed={};try{parsed=JSON.parse(raw)}catch{}if(result.ok&&env.EVENTS&&parsed&&parsed.status!==false)await env.EVENTS.put(key,JSON.stringify(parsed),{expirationTtl:31536000});return result}
if(url.pathname==="/api/sandbox/set-callback"&&request.method==="POST"){
  if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Pendaftaran callback eksperimen dikunci saat Worker berada di Production."},403);
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  if(!env.KIRIMINAJA_API_KEY)return reply({ok:false,error:"Sandbox API key belum dipasang."},503);
  const b=await bodyOf(request),callback=String(b?.url||"").trim();
  const expected="https://fucktherules-kiriminaja.gooletok.workers.dev/kiriminaja/webhook";
  if(callback!==expected)return reply({ok:false,error:"URL callback tidak sesuai endpoint Sandbox FTRS."},400);
  return upstream(env,"/api/mitra/set_callback",{url:callback});
}
if(url.pathname==="/api/sandbox/events"&&request.method==="POST"){
  if(env.KIRIMINAJA_ENV==="production")return reply({ok:false,error:"Pembacaan event eksperimen dikunci saat Worker berada di Production."},403);
  if(!await ftrsAdmin(request))return reply({ok:false,error:"Akses hanya untuk admin FTRS terverifikasi."},403);
  const b=await bodyOf(request),orderId=String(b?.order_id||"").trim();
  if(!/^FTRS-SBX-[A-Za-z0-9_-]{4,24}$/.test(orderId))return reply({ok:false,error:"Order ID eksperimen tidak valid."},400);
  const histories=await env.EVENTS.get("sandbox:timeline:"+orderId,"json")||[];
  const lastAttempt=await env.EVENTS.get("webhook:last-attempt:"+orderId,"json")||null;
  return reply({ok:true,order_id:orderId,source:"kiriminaja_webhook",histories:Array.isArray(histories)?histories:[],last_attempt:lastAttempt});
}
if(url.pathname==="/kiriminaja/webhook"&&request.method==="POST"){
  const receivedAt=new Date().toISOString();
  if(!env.EVENTS)return reply({success:false,error:{id:"STORAGE_UNAVAILABLE",message:"Webhook storage is not configured."}},503);

  const authHeader=request.headers.get("Authorization")||"";
  const authToken=authHeader.replace(/^Bearer\s+/i,"").trim();
  const allowedTokens=[env.KIRIMINAJA_API_KEY,env.KIRIMINAJA_WEBHOOK_SECRET].filter(Boolean);
  const authMatch=!!authToken&&allowedTokens.some(token=>token===authToken);
  const authScheme=authHeader.toLowerCase().startsWith("bearer ")?"bearer":(authHeader?"other":"missing");
  const event=await bodyOf(request);
  const method=String(event?.method||"").trim().toLowerCase();
  const data=Array.isArray(event?.data)?event.data:(event?.data?[event.data]:[]);
  const orderIds=[...new Set(data.map(x=>String(x?.order_id||"").trim()).filter(x=>/^FTRS-SBX-[A-Za-z0-9_-]{4,24}$/.test(x)))];
  const diagnostic={
    received_at:receivedAt,
    request_method:request.method,
    content_type:request.headers.get("Content-Type")||"",
    user_agent:request.headers.get("User-Agent")||"",
    authorization_present:!!authHeader,
    authorization_scheme:authScheme,
    authorization_matches_configured_token:authMatch,
    payload_valid:!!event,
    event_method:method||null,
    order_ids:orderIds,
    event_items:data.length
  };
  const diagTargets=orderIds.length?orderIds:["unknown"];
  for(const oid of diagTargets)await env.EVENTS.put("webhook:last-attempt:"+oid,JSON.stringify(diagnostic),{expirationTtl:7776000});

  if(!authMatch)return reply({success:false,error:{id:"UNAUTHORIZED",message:"Missing or invalid Bearer API key on callback request."}},401);
  if(!event)return reply({success:false,error:{id:"INVALID_JSON",message:"Callback body must be valid JSON."}},400);

  const id=String(event.event_id||event.id||(
    method+":"+data.map(x=>[x?.order_id,x?.awb,x?.date,x?.shipped_at,x?.finished_at,x?.returned_at,x?.rejected_at,x?.reason,x?.sorting_code].join("|")).join(",")
  )||crypto.randomUUID()).replace(/[^a-zA-Z0-9._:-]/g,"_").slice(0,180);
  await env.EVENTS.put("event:"+id,JSON.stringify({received_at:receivedAt,payload:event}),{expirationTtl:7776000});

  const rows=normalizeSandboxWebhook(event,receivedAt);
  for(const row of rows){
    const key="sandbox:timeline:"+row.order_id;
    const stored=await env.EVENTS.get(key,"json");
    const history=Array.isArray(stored)?stored:[];
    if(!history.some(x=>webhookRowSignature(x)===webhookRowSignature(row)))history.push(row);
    history.sort(compareWebhookRows);
    await env.EVENTS.put(key,JSON.stringify(history.slice(-50)),{expirationTtl:7776000});
  }

  return reply({success:true,error:{id:"",message:""},received:true,event_id:id,sandbox_events:rows.length});
}
return reply({ok:false,error:"Not found"},404)}};
