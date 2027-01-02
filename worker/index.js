import {database} from './database.js';
import {ZipWriter} from '@zip.js/zip.js';
import {CHUNK,DAY,now,id,fail,json,safeName,safeMime,partSize,validateUpload,disposition,uuid} from './util.js';
import {auth,login,logout,cleanUser,createUser,resetPassword,bootstrap} from './auth.js';
import {cap,local,proxyMedia,usage,summary,getUpload,listParts,signPart,directPartBase,signedGet,log,reconcileCompleted,erase,cleanup} from './storage.js';
const publicRow=r=>({id:r.id,user_id:r.user_id,uploader:r.uploader,event:r.event,event_date:r.event_date,description:r.description,filename:r.filename,mime:r.mime,size:r.size,modified:r.modified,sha256:r.sha256,status:r.status,created_at:r.created_at,completed_at:r.completed_at,expires_at:r.expires_at,received_at:r.received_at,request_id:r.request_id});
const admin=u=>{if(u.role!=='admin')fail(403,'Administrator permission required.')};
const mediaManager=u=>{if(u.role!=='admin'&&!u.test_mode)fail(403,'Administrator permission required.')};
const guestMode=env=>env.GUEST_TEST_MODE==='true';
const guestId='b021ce6a-88b0-4e1e-bf57-a21d5ab07d99';
async function guestUser(env){
 const username='snappy-test-guest';
 await bootstrap(env);
 const existing=await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(guestId).first();
 if(!existing)await env.DB.prepare('INSERT OR IGNORE INTO users(id,username,display_name,role,created_at) VALUES(?,?,?,?,?)').bind(guestId,username,'Test workspace','camera',now()).run();
 const row=await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(guestId).first();
 if(!row||row.username!==username||row.role!=='camera'||row.auth_id||row.password_hash||row.blocked)fail(503,'Test workspace unavailable.');
 return {...row,test_mode:true};
}
async function body(req){if(Number(req.headers.get('content-length')||0)>262144)fail(413,'Request too large.');try{return await req.json()}catch{fail(400,'Invalid JSON.')}}
const frontendOrigin='https://snappy-wine.vercel.app';
const isProxyPath=p=>/^\/api\/(?:uploads\/[a-f0-9-]+\/part\/\d+|files\/[a-f0-9-]+\/download)$/.test(p);
const pilotCors=(req,env)=>guestMode(env)&&req.headers.get('origin')===frontendOrigin&&isProxyPath(new URL(req.url).pathname);
function corsResponse(req,env,response){
 if(!pilotCors(req,env))return response;
 const headers=new Headers(response.headers);
 headers.set('Access-Control-Allow-Origin',frontendOrigin);
 headers.set('Access-Control-Expose-Headers','ETag, Content-Length, Content-Range, Accept-Ranges');
 headers.append('Vary','Origin');
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
function guard(req,env){if(['POST','PUT','PATCH','DELETE'].includes(req.method)){
 const origin=req.headers.get('origin');
 if(origin&&origin!==new URL(req.url).origin&&origin!==frontendOrigin)fail(403,'Cross-origin request rejected.');
 if(req.headers.get('sec-fetch-site')==='cross-site'&&!pilotCors(req,env))fail(403,'Cross-site request rejected.');
}}
async function init(env,u,b){validateUpload(b,cap(env));
 let row=await env.DB.prepare('SELECT * FROM uploads WHERE user_id=? AND request_id=?').bind(u.id,b.requestId).first();
 if(row){if(row.sha256!==b.sha256||row.size!==b.size)fail(409,'Upload ID belongs to a different source file.');if(row.status==='completing')row=await reconcileCompleted(env,row);if(['cancelled','deleted','deleting'].includes(row.status))fail(409,'Upload expired or was deleted. Add the file again.');if(row.status==='creating')fail(409,'Upload creation pending. Retry shortly.');return {...publicRow(row),parts:await listParts(env,row)}}
 const duplicate=await env.DB.prepare("SELECT * FROM uploads WHERE user_id=? AND event=? AND event_date=? AND sha256=? AND size=? AND status='completed' AND expires_at>? LIMIT 1").bind(u.id,b.event.trim(),b.eventDate,b.sha256,b.size,now()).first();if(duplicate)return {...publicRow(duplicate),parts:[]};
 const uid=id(),t=now(),key=u.id+'/'+uid;const filename=safeName(b.filename);
 const r=await env.DB.prepare(`INSERT OR IGNORE INTO uploads(id,user_id,request_id,event,event_date,description,filename,mime,size,modified,fingerprint,sha256,object_key,status,created_at,updated_at)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,'creating',?,? WHERE (SELECT COALESCE(SUM(size),0) FROM uploads WHERE status IN ('creating','pending','completing','completed','deleting'))+?<=?`)
 .bind(uid,u.id,b.requestId,b.event.trim(),b.eventDate,b.description,filename,safeMime(b.mime),b.size,b.modified,b.fingerprint,b.sha256,key,t,t,b.size,cap(env)).run();
 if(!r.meta.changes){row=await env.DB.prepare('SELECT * FROM uploads WHERE user_id=? AND request_id=?').bind(u.id,b.requestId).first();if(row)fail(409,'Upload session already exists. Retry.');fail(507,'Not enough shared storage. Wait for the office to free space.')}
 let multipart;try{await usage(env,1);multipart=await env.MEDIA.createMultipartUpload(key,{httpMetadata:{contentType:safeMime(b.mime)},customMetadata:{sha256:b.sha256,originalName:filename}});await env.DB.prepare("UPDATE uploads SET status='pending',upload_id=?,updated_at=? WHERE id=? AND status='creating'").bind(multipart.uploadId,now(),uid).run()}catch(e){if(multipart)await multipart.abort();await env.DB.prepare("UPDATE uploads SET status='cancelled',updated_at=? WHERE id=? AND status='creating'").bind(now(),uid).run();throw e}
 row=await env.DB.prepare('SELECT * FROM uploads WHERE id=?').bind(uid).first();return {...publicRow(row),parts:[]}
}
async function ack(env,row,n,etag){if(!Number.isInteger(n)||n<1||partSize(row.size,n)<=0||typeof etag!=='string'||!/^[\x21-\x7e]{1,256}$/.test(etag))fail(400,'Invalid part receipt.');await env.DB.batch([env.DB.prepare('INSERT INTO parts(upload_id,part_number,etag,size) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM uploads WHERE id=? AND status=\'pending\') ON CONFLICT(upload_id,part_number) DO UPDATE SET etag=excluded.etag,size=excluded.size').bind(row.id,n,etag.replace(/^"|"$/g,''),partSize(row.size,n),row.id),env.DB.prepare("UPDATE uploads SET updated_at=? WHERE id=? AND status='pending'").bind(now(),row.id)]);return {ok:true}}
async function complete(env,u,row){if(row.status==='completed')return publicRow(row);if(row.status==='completing'){const resolved=await reconcileCompleted(env,row);if(resolved.status==='completed')return publicRow(resolved);if(now()-row.updated_at<120000)fail(409,'Completion still in progress. Retry shortly.');await env.DB.prepare("UPDATE uploads SET status='pending',updated_at=? WHERE id=? AND status='completing'").bind(now(),row.id).run();row={...row,status:'pending'}}
 if(row.status!=='pending')fail(409,'Upload is not active.');
 const parts=await listParts(env,row),count=Math.ceil(row.size/CHUNK);
 if(parts.length!==count||parts.some((p,i)=>p.part_number!==i+1||p.size!==partSize(row.size,i+1)))fail(409,'Upload still has missing parts.');
 await usage(env,1,1);const locked=await env.DB.prepare("UPDATE uploads SET status='completing',updated_at=? WHERE id=? AND status='pending'").bind(now(),row.id).run();if(!locked.meta.changes)fail(409,'Upload state changed. Retry.');
 try{const obj=await env.MEDIA.resumeMultipartUpload(row.object_key,row.upload_id).complete(parts.map(p=>({partNumber:p.part_number,etag:p.etag})));if(obj.size!==row.size){await env.MEDIA.delete(row.object_key);await env.DB.prepare("UPDATE uploads SET status='cancelled' WHERE id=?").bind(row.id).run();fail(409,'Stored file size mismatch. Upload again.')}const t=now();await env.DB.prepare("UPDATE uploads SET status='completed',completed_at=?,expires_at=?,updated_at=? WHERE id=? AND status='completing'").bind(t,t+Number(env.RETENTION_DAYS||7)*DAY,t,row.id).run();await log(env,u,'uploaded',row.id,row.filename);return publicRow({...row,status:'completed',completed_at:t,expires_at:t+Number(env.RETENTION_DAYS||7)*DAY})}
 catch(e){const q=await env.DB.prepare('SELECT * FROM uploads WHERE id=?').bind(row.id).first();if(q.status==='completing'){const fixed=await reconcileCompleted(env,q);if(fixed.status==='completed')return publicRow(fixed);await env.DB.prepare("UPDATE uploads SET status='pending',updated_at=? WHERE id=? AND status='completing'").bind(now(),row.id).run()}throw e}
}
async function selectFiles(env,u,ids){if(!Array.isArray(ids)||ids.length<1||ids.length>1000||ids.some(x=>!uuid(x)))fail(400,'Select 1–1000 files.');const unique=[...new Set(ids)],rows=[];for(let i=0;i<unique.length;i+=75){const group=unique.slice(i,i+75);const r=await env.DB.prepare("SELECT * FROM uploads WHERE id IN ("+group.map(()=>'?').join(',')+") AND status='completed' AND expires_at>? AND (?='admin' OR user_id=?)").bind(...group,now(),u.role,u.id).all();rows.push(...r.results)}if(rows.length!==unique.length)fail(410,'A selected file is unavailable or unauthorized.');return rows}
async function zipResponse(env,u,rows,ctx){if(!local(env)&&env.ENABLE_WORKER_ZIP!=='true')fail(409,'Use a desktop Chromium browser for direct-to-disk ZIP downloads. Server ZIP requires an approved deployment configuration.');await usage(env,0,rows.length);const pipe=new TransformStream();const writer=new ZipWriter(pipe.writable,{useWebWorkers:false,level:0,zip64:true,bufferedWrite:false});const job=(async()=>{const used=new Set();try{for(const r of rows){const obj=await env.MEDIA.get(r.object_key);if(!obj)throw Error('File unavailable');let name=safeName(r.filename);if(used.has(name))name=r.id.slice(0,8)+'_'+name;used.add(name);await writer.add(name,obj.body,{level:0,zip64:true,useWebWorkers:false,bufferedWrite:false});}await writer.close();}catch(e){console.error('ZIP failed',e.message);try{await pipe.writable.abort(e)}catch{}}})();ctx.waitUntil(job);return new Response(pipe.readable,{headers:{'content-type':'application/zip','content-disposition':'attachment; filename="snappy-media.zip"','cache-control':'no-store','x-content-type-options':'nosniff'}})}
async function api(req,env,ctx){guard(req,env);const {pathname,searchParams}=new URL(req.url),m=req.method;
 if(pathname==='/api/login'&&m==='POST'){if(guestMode(env))fail(403,'Login is disabled in test mode.');return login(req,env,await body(req));}
 if(pathname==='/api/logout'&&m==='POST'){if(guestMode(env))fail(403,'Login is disabled in test mode.');return logout(req,env);}
 if(pathname==='/api/health')return json({ok:true,mode:local(env)?'local':'production',testMode:guestMode(env),chunkSize:CHUNK,mediaTransport:proxyMedia(env)?'worker-binding':'signed-r2'});
 const u=guestMode(env)?await guestUser(env):await auth(req,env);
 if(pathname==='/api/me')return json({user:{...cleanUser(u),test_mode:!!u.test_mode},local:local(env)});
 if(pathname==='/api/storage')return json(await summary(env,u.test_mode?u.id:null));
 if(pathname==='/api/files'&&m==='GET'){const rows=await env.DB.prepare("SELECT a.*,u.display_name AS uploader FROM uploads a JOIN users u ON a.user_id=u.id WHERE a.status='completed' AND a.expires_at>? AND (?='admin' OR a.user_id=?) ORDER BY a.created_at DESC LIMIT 2000").bind(now(),u.role,u.id).all();return json({files:rows.results.map(publicRow)})}
 if(pathname==='/api/uploads'&&m==='GET'){const rows=await env.DB.prepare("SELECT a.*,COALESCE((SELECT SUM(p.size) FROM parts p WHERE p.upload_id=a.id),0) AS uploaded_bytes FROM uploads a WHERE user_id=? AND status IN ('creating','pending','completing') ORDER BY created_at DESC LIMIT 1000").bind(u.id).all();return json({uploads:rows.results.map(r=>({...publicRow(r),uploaded_bytes:Number(r.uploaded_bytes||0)}))})}
 if(pathname==='/api/uploads'&&m==='POST'){const row=await init(env,u,await body(req));return json({...row,partUploadBase:row.status==='pending'?directPartBase(env,row):null},201)}
 let match=pathname.match(/^\/api\/uploads\/([a-f0-9-]+)(?:\/(sign|ack|complete|part)(?:\/(\d+))?)?$/);
 if(match){let row=await getUpload(env,u,match[1]);const action=match[2],n=Number(match[3]);
 if(!action&&m==='GET'){if(row.status==='completing')row=await reconcileCompleted(env,row);return json({...publicRow(row),parts:await listParts(env,row)})}
 if(!action&&m==='DELETE'){if(!['pending','creating','cancelled'].includes(row.status)&&!(row.status==='deleting'&&!row.completed_at))fail(409,'Only incomplete uploads can be cancelled.');await erase(env,row,u,'cancelled');return json({ok:true})}
 if(action==='complete'&&m==='POST')return json(await complete(env,u,row));
 if(row.status!=='pending')fail(409,'Upload is no longer active.');
 if(action==='sign'&&m==='POST'){const b=await body(req);await env.DB.prepare("UPDATE uploads SET updated_at=? WHERE id=? AND status='pending'").bind(now(),row.id).run();return json(await signPart(env,row,Number(b.partNumber)))}
 if(action==='part'&&m==='PUT'&&proxyMedia(env)){const size=partSize(row.size,n);if(!Number.isInteger(n)||n<1||size<=0||Number(req.headers.get('content-length'))!==size)fail(400,'Incorrect chunk length.');await usage(env,1);const p=await env.MEDIA.resumeMultipartUpload(row.object_key,row.upload_id).uploadPart(n,req.body);await ack(env,row,n,p.etag);return json({etag:p.etag},200,{etag:p.etag})}
 if(action==='ack'&&m==='POST'){const b=await body(req);return json(await ack(env,row,Number(b.partNumber),b.etag))}
 }
 match=pathname.match(/^\/api\/files\/([a-f0-9-]+)\/(download|url|receive|delete)$/);
 if(match){const row=await getUpload(env,u,match[1],u.role==='admin');const action=match[2];if(action==='delete'&&m==='DELETE'){mediaManager(u);const b=await body(req);if(b.confirm!==true)fail(400,'Explicit deletion confirmation required.');if(row.status==='deleted')return json({ok:true});if(row.status!=='completed'&&!(row.status==='deleting'&&row.completed_at))fail(410,'File has expired or is unavailable.');await erase(env,row,u,'deleted');return json({ok:true})}if(row.status!=='completed'||row.expires_at<=now())fail(410,'File has expired or is unavailable.');
 if(action==='url'&&m==='GET')return json({url:await signedGet(env,row,searchParams.get('inline')==='1'&&/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(row.mime)),filename:row.filename,sha256:row.sha256});
 if(action==='download'&&m==='GET'){const inline=searchParams.get('inline')==='1'&&/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(row.mime);if(!proxyMedia(env)){if(!inline)await log(env,u,'download requested',row.id,row.filename);return Response.redirect(await signedGet(env,row,inline),302);}await usage(env,0,1);const obj=await env.MEDIA.get(row.object_key,{range:req.headers});if(!obj)fail(410,'File no longer in storage.');const headers=new Headers({'content-type':inline?row.mime:'application/octet-stream','content-disposition':disposition(row.filename,inline),'cache-control':'private, no-store','accept-ranges':'bytes','x-content-type-options':'nosniff'});let status=200;if(obj.range&&'offset' in obj.range&&req.headers.has('range')){status=206;headers.set('content-range',`bytes ${obj.range.offset}-${obj.range.offset+obj.range.length-1}/${row.size}`);headers.set('content-length',String(obj.range.length))}else headers.set('content-length',String(row.size));if(!inline)await log(env,u,'download requested',row.id,row.filename);return new Response(obj.body,{status,headers})}
 if(action==='receive'&&m==='POST'){mediaManager(u);await env.DB.prepare('UPDATE uploads SET received_at=COALESCE(received_at,?) WHERE id=?').bind(now(),row.id).run();await log(env,u,'receipt confirmed',row.id,row.filename);return json({ok:true})}
 }
 if(pathname==='/api/bulk/zip-form'&&m==='POST'){const b=await req.formData();let ids;try{ids=JSON.parse(b.get('ids'))}catch{fail(400,'Invalid selection.')}return zipResponse(env,u,await selectFiles(env,u,ids),ctx)}
 if(pathname==='/api/bulk/zip'&&m==='POST'){const b=await body(req);return zipResponse(env,u,await selectFiles(env,u,b.ids),ctx)}
 if(pathname==='/api/bulk/receipt'&&m==='POST'){mediaManager(u);const b=await body(req);if(b.confirm!==true)fail(400,'Confirm successful local download.');const rows=await selectFiles(env,u,b.ids);for(let i=0;i<rows.length;i+=40){const group=rows.slice(i,i+40);await env.DB.batch(group.flatMap(r=>[env.DB.prepare('UPDATE uploads SET received_at=COALESCE(received_at,?) WHERE id=?').bind(now(),r.id),env.DB.prepare('INSERT INTO activity(user_id,action,upload_id,detail,created_at) VALUES(?,?,?,?,?)').bind(u.id,'receipt confirmed',r.id,r.filename,now())]))}return json({ok:true})}
 if(pathname==='/api/users'&&m==='GET'){admin(u);return json({users:(await env.DB.prepare('SELECT * FROM users ORDER BY created_at').all()).results.map(cleanUser)})}
 if(pathname==='/api/users'&&m==='POST'){admin(u);const userId=await createUser(env,await body(req));await log(env,u,'account created',null,userId);return json({id:userId},201)}
 match=pathname.match(/^\/api\/users\/([a-f0-9-]+)$/);if(match&&m==='PATCH'){admin(u);const target=await env.DB.prepare('SELECT * FROM users WHERE id=?').bind(match[1]).first();if(!target||target.role==='admin')fail(403,'Only camera accounts can be managed here.');const b=await body(req);if(typeof b.blocked==='boolean'){await env.DB.batch([env.DB.prepare('UPDATE users SET blocked=? WHERE id=?').bind(Number(b.blocked),target.id),env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(target.id)]);await log(env,u,b.blocked?'account blocked':'account unblocked',null,target.username)}if(b.password!==undefined){await resetPassword(env,target,b.password);await log(env,u,'password reset',null,target.username)}return json({ok:true})}
 if(pathname==='/api/activity'&&m==='GET'){admin(u);return json({activity:(await env.DB.prepare('SELECT a.*,u.display_name AS actor FROM activity a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 150').all()).results})}
 if(pathname==='/api/cleanup'&&m==='POST'){admin(u);await cleanup(env);return json({ok:true})}
 fail(404,'Endpoint not found.')
}
export default {async fetch(req,env,ctx){if(!new URL(req.url).pathname.startsWith('/api/'))return env.ASSETS.fetch(req);let db;try{
 if(req.method==='OPTIONS'){
  if(!pilotCors(req,env))fail(403,'Cross-origin request rejected.');
  const method=req.headers.get('access-control-request-method');
  if(!['PUT','GET','HEAD'].includes(method))fail(403,'Cross-origin method rejected.');
  return corsResponse(req,env,new Response(null,{status:204,headers:{'Access-Control-Allow-Methods':'PUT, GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Range','Access-Control-Max-Age':'300'}}));
 }
 if(local(env)&&/\.(workers\.dev|pages\.dev)$/.test(new URL(req.url).hostname))fail(503,'Local configuration cannot be used on a public deployment.');db=database(env);return corsResponse(req,env,await api(req,{...env,DB:db.db},ctx))}catch(e){if(!e.status)console.error('API failure',e.message);return corsResponse(req,env,json({error:e.status?e.message:'Request failed. Please retry.'},e.status||500))}finally{if(db)ctx.waitUntil(db.close())}},async scheduled(_event,env,ctx){ctx.waitUntil((async()=>{const db=database(env);try{await cleanup({...env,DB:db.db})}finally{await db.close()}})())}}

