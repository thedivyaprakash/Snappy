import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CHUNK,partSize,safeName,validateUpload,disposition} from '../worker/util.js';
import {pgQuery} from '../worker/database.js';
import {AwsClient} from 'aws4fetch';
test('multipart chunk sizing and names',()=>{assert.equal(partSize(CHUNK+15,1),CHUNK);assert.equal(partSize(CHUNK+15,2),15);assert.notEqual(safeName('../evil/file.mp4'),'../evil/file.mp4');assert.ok(!disposition('bad\r\nname').includes('\n'));assert.throws(()=>validateUpload({},9500000000))});
test('production SQL translation preserves bound placeholders and conflict handling',()=>{assert.equal(pgQuery('INSERT OR IGNORE INTO usage(month) VALUES(?)'),'INSERT INTO usage(month) VALUES($1) ON CONFLICT DO NOTHING');assert.equal(pgQuery('SELECT * FROM uploads WHERE id=? AND status=?'),'SELECT * FROM uploads WHERE id=$1 AND status=$2')});
test('presigned upload authorization includes exact Content-Length and query expiration',async()=>{const c=new AwsClient({accessKeyId:'not-real',secretAccessKey:'not-real',region:'auto',service:'s3'});const url=new URL('https://example.r2.cloudflarestorage.com/private/file?uploadId=fake&partNumber=1&X-Amz-Expires=300');const r=await c.sign(url.toString(),{method:'PUT',headers:{'Content-Length':String(CHUNK)},aws:{signQuery:true,allHeaders:true}});const q=new URL(r.url).searchParams;assert.ok(q.get('X-Amz-SignedHeaders').includes('content-length'));assert.equal(q.get('X-Amz-Expires'),'300')});
test('storage cap defaults to conservative guest limit and supports bounded pilot override',async()=>{const {cap}=await import('../worker/storage.js');assert.equal(cap({GUEST_TEST_MODE:'true'}),500000000);assert.equal(cap({GUEST_TEST_MODE:'true',GUEST_STORAGE_CAP:'9500000000'}),9500000000);assert.equal(cap({GUEST_TEST_MODE:'true',GUEST_STORAGE_CAP:'10000000000',STORAGE_CAP:'3000000000'}),3000000000);assert.equal(cap({GUEST_TEST_MODE:'true',GUEST_STORAGE_CAP:'invalid'}),500000000);assert.equal(cap({STORAGE_CAP:'10000000000'}),9500000000)});
test('production password-free transport does not require S3 signing credentials',async()=>{
 const {signPart,signedGet}=await import('../worker/storage.js');
 const env={APP_ENV:'production',GUEST_TEST_MODE:'true'};
 const row={id:'12345678-1234-1234-1234-123456789abc',size:CHUNK,filename:'original.mp4'};
 const part=await signPart(env,row,1);
 assert.equal(part.acknowledgedByWorker,true);
 assert.equal(part.url,'https://snappy-production.divyaprakash1215.workers.dev/api/uploads/'+row.id+'/part/1');
 assert.equal(await signedGet(env,row),'https://snappy-production.divyaprakash1215.workers.dev/api/files/'+row.id+'/download');
});

test('event is optional and defaults without changing file integrity checks',()=>{const input={requestId:'12345678-1234-1234-1234-123456789abc',size:1,sha256:'a'.repeat(64),fingerprint:'a'.repeat(64),modified:1,filename:'sample.png',eventDate:'2026-12-29',description:''};assert.equal(validateUpload({...input},9500000000).event,'General upload');assert.equal(validateUpload({...input,event:'  '},9500000000).event,'General upload');assert.throws(()=>validateUpload({...input,event:12},9500000000));assert.throws(()=>validateUpload({...input,sha256:'invalid'},9500000000))});
test('direct binding upload URL is available only for binding transport',async()=>{const {directPartBase}=await import('../worker/storage.js');const row={id:'12345678-1234-1234-1234-123456789abc'};assert.equal(directPartBase({APP_ENV:'local'},row),'/api/uploads/'+row.id+'/part/');assert.equal(directPartBase({APP_ENV:'production',GUEST_TEST_MODE:'true'},row),'https://snappy-production.divyaprakash1215.workers.dev/api/uploads/'+row.id+'/part/');assert.equal(directPartBase({APP_ENV:'production'},row),null)});

test('bounded bulk actions finish all items even when one fails',async()=>{const {settleLimited}=await import('../src/api.js');let active=0,max=0;const results=await settleLimited([1,2,3,4,5,6,7,8,9],async n=>{max=Math.max(max,++active);await new Promise(r=>setTimeout(r,5));active--;if(n===3)throw Error('failure');return n*2});assert.equal(max,4);assert.equal(results.filter(r=>r.ok).length,8);assert.equal(results[2].error.message,'failure');assert.equal(results[8].value,18)});
