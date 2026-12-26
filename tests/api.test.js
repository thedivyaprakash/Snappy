import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
const base=process.env.TEST_URL||'http://127.0.0.1:8787/api';
const h=b=>createHash('sha256').update(b).digest('hex');
const C=8*1024*1024;
const req=async(path,{cookie,method='GET',body,raw}={})=>{const r=await fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):raw});const content=r.headers.get('content-type')||'';return {status:r.status,body:content.includes('application/json')?await r.json():Buffer.from(await r.arrayBuffer()),cookie:r.headers.get('set-cookie')?.split(';')[0],headers:r.headers}};
const login=async(username,password)=>{const a=await req('/login',{method:'POST',body:{username,password}});assert.equal(a.status,200,JSON.stringify(a.body));return a.cookie};
const begin=(cookie,b,extra={})=>req('/uploads',{cookie,method:'POST',body:{requestId:randomUUID(),event:'Integration test '+randomUUID(),eventDate:'2026-12-26',description:'',filename:'Original.mp4',mime:'video/mp4',size:b.length,modified:1,fingerprint:h(b),sha256:h(b),...extra}});
async function chunk(cookie,id,n,b){const s=await req('/uploads/'+id+'/sign',{cookie,method:'POST',body:{partNumber:n}});assert.equal(s.status,200,JSON.stringify(s.body));const r=await fetch(new URL(s.body.url,base),{method:'PUT',headers:{cookie},body:b});assert.equal(r.status,200,await r.text());const ack=await req('/uploads/'+id+'/ack',{cookie,method:'POST',body:{partNumber:n,etag:r.headers.get('etag')}});assert.equal(ack.status,200,JSON.stringify(ack.body))}
test('end-to-end: interrupted multipart, exact bytes, ownership, receipt, ZIP, deletion and quota',async()=>{
 assert.equal((await req('/files')).status,401);
 const admin=await login('admin','LocalAdmin-2026!'),cam=await login('camera01','LocalCamera-2026!');
 const who=await req('/me',{cookie:cam});assert.equal(who.body.user.role,'camera');
 const username='test'+randomUUID().slice(0,8);
 const created=await req('/users',{cookie:admin,method:'POST',body:{username,displayName:'Other camera',password:'LongTestPass-2026!'}});assert.equal(created.status,201,JSON.stringify(created.body));const other=await login(username,'LongTestPass-2026!');
 const data=randomBytes(C+123456),b=await begin(cam,data);assert.equal(b.status,201,JSON.stringify(b.body));const id=b.body.id;assert.equal(b.body.status,'pending');
 assert.equal((await req('/uploads/'+id,{cookie:other})).status,404);
 await chunk(cam,id,1,data.subarray(0,C));
 let state=await req('/uploads/'+id,{cookie:cam});assert.equal(state.body.parts.length,1);
 assert.equal((await req('/uploads/'+id+'/complete',{cookie:cam,method:'POST',body:{}})).status,409);
 await chunk(cam,id,2,data.subarray(C));const complete=await req('/uploads/'+id+'/complete',{cookie:cam,method:'POST',body:{}});assert.equal(complete.status,200,JSON.stringify(complete.body));assert.equal(complete.body.status,'completed');
 assert.equal((await req('/uploads/'+id+'/complete',{cookie:cam,method:'POST',body:{}})).status,200);
 assert.equal((await req('/files/'+id+'/download',{cookie:other})).status,404);
 const delivered=await req('/files/'+id+'/download',{cookie:admin});assert.equal(delivered.status,200);assert.equal(h(delivered.body),h(data));
 assert.equal((await req('/files/'+id+'/receive',{cookie:cam,method:'POST',body:{}})).status,403);
 assert.equal((await req('/uploads/'+id,{cookie:cam,method:'DELETE'})).status,409);
 const zip=await req('/bulk/zip',{cookie:admin,method:'POST',body:{ids:[id]}});assert.equal(zip.status,200);assert.equal(zip.body.readUInt32LE(0),0x04034b50);await import('node:fs').then(fs=>fs.writeFileSync('/tmp/fieldrelay-test.zip',zip.body));
 assert.equal((await req('/bulk/receipt',{cookie:admin,method:'POST',body:{ids:[id],confirm:true}})).status,200);
 assert.equal((await req('/files/'+id+'/delete',{cookie:cam,method:'DELETE',body:{confirm:true}})).status,403);
 assert.equal((await req('/files/'+id+'/delete',{cookie:admin,method:'DELETE',body:{confirm:true}})).status,200);
 assert.equal((await req('/files/'+id+'/download',{cookie:admin})).status,410);
 const big= await begin(cam,Buffer.from('a'),{size:6000000000});assert.equal(big.status,201,JSON.stringify(big.body));
 const overflow=await begin(other,Buffer.from('b'),{size:4000000000});assert.equal(overflow.status,507,JSON.stringify(overflow.body));
 assert.equal((await req('/uploads/'+big.body.id,{cookie:cam,method:'DELETE'})).status,200);
 const block=await req('/users/'+created.body.id,{cookie:admin,method:'PATCH',body:{blocked:true}});assert.equal(block.status,200);assert.equal((await req('/me',{cookie:other})).status,401);
});
test('15 independent identities cannot reserve above shared cap',async()=>{const admin=await login('admin','LocalAdmin-2026!');const accounts=await Promise.all(Array.from({length:15},async(_,i)=>{const username='load'+randomUUID().slice(0,8);const r=await req('/users',{cookie:admin,method:'POST',body:{username,displayName:'Load '+i,password:'LongTestPass-2026!'}});assert.equal(r.status,201);return login(username,'LongTestPass-2026!')}));const start=await req('/storage',{cookie:admin});const size=1000000000;const results=await Promise.all(accounts.map((cookie,i)=>begin(cookie,Buffer.from('load '+i),{size})));const success=results.filter(r=>r.status===201);assert.equal(success.length,Math.min(15,Math.floor(start.body.free/size)));assert.ok(results.every(r=>[201,507].includes(r.status)));const end=await req('/storage',{cookie:admin});assert.ok(end.body.stored+end.body.reserved<=end.body.cap);await Promise.all(results.map((r,i)=>r.status===201?req('/uploads/'+r.body.id,{cookie:accounts[i],method:'DELETE'}):null))});
test('bulk batch: 40 of 100 complete before interruption, remaining 60 resume without duplicates',async()=>{const admin=await login('admin','LocalAdmin-2026!'),cam=await login('camera01','LocalCamera-2026!');const event='Batch test '+randomUUID();const files=Array.from({length:100},(_,i)=>({bytes:Buffer.from('original '+i),filename:'image-'+i+'.jpg',requestId:randomUUID()}));async function send(f){const r=await begin(cam,f.bytes,{event,filename:f.filename,mime:'image/jpeg',requestId:f.requestId});assert.equal(r.status,201,JSON.stringify(r.body));if(r.body.status==='completed')return r.body.id;await chunk(cam,r.body.id,1,f.bytes);const c=await req('/uploads/'+r.body.id+'/complete',{cookie:cam,method:'POST',body:{}});assert.equal(c.status,200);return r.body.id}
 const first=[];for(let i=0;i<40;i+=5)first.push(...await Promise.all(files.slice(i,i+5).map(send)));let listing=await req('/files',{cookie:admin});assert.equal(listing.body.files.filter(f=>f.event===event).length,40);
 const repeated=await send(files[0]);assert.equal(repeated,first[0]);const remaining=[];for(let i=40;i<100;i+=5)remaining.push(...await Promise.all(files.slice(i,i+5).map(send)));listing=await req('/files',{cookie:admin});assert.equal(listing.body.files.filter(f=>f.event===event).length,100);assert.equal(new Set([...first,...remaining]).size,100);
 for(const id of [...first,...remaining])await req('/files/'+id+'/delete',{cookie:admin,method:'DELETE',body:{confirm:true}})
});
