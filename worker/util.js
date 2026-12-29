export const CHUNK=8*1024*1024, DAY=86400000;
export const now=()=>Date.now();
export const id=()=>crypto.randomUUID();
export const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export const sha=async s=>hex(await crypto.subtle.digest('SHA-256',typeof s==='string'?new TextEncoder().encode(s):s));
export const safeName=s=>String(s||'file').replace(/[\\/\x00-\x1f\x7f]/g,'_').replace(/^\.+/,'_').slice(0,200)||'file';
export const partSize=(size,n)=>Math.min(CHUNK,size-(n-1)*CHUNK);
export const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
export const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers}});
export const uuid=s=>typeof s==='string'&&/^[0-9a-f-]{36}$/i.test(s);
export const hashValid=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
export function safeMime(s){return typeof s==='string'&&/^(image|video)\/[a-zA-Z0-9.+-]{1,70}$/.test(s)?s:'application/octet-stream'}
export function validateUpload(b,cap){if(!b||typeof b!=='object')fail(400,'Invalid file or event details.');if(b.event==null||(typeof b.event==='string'&&!b.event.trim()))b.event='General upload';if(!uuid(b.requestId)||!Number.isSafeInteger(b.size)||b.size<1||b.size>cap||!hashValid(b.sha256)||!hashValid(b.fingerprint)||!Number.isSafeInteger(b.modified)||typeof b.filename!=='string'||!b.filename.trim()||typeof b.event!=='string'||!b.event.trim()||b.event.length>120||!/^\d{4}-\d{2}-\d{2}$/.test(b.eventDate)||typeof b.description!=='string'||b.description.length>500)fail(400,'Invalid file or event details.');return b}
export const month=()=>new Date().toISOString().slice(0,7);
export function disposition(name,inline=false){return `${inline?'inline':'attachment'}; filename="${safeName(name).replace(/[^\x20-\x7e]|[";]/g,'_')}"; filename*=UTF-8''${encodeURIComponent(safeName(name)).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`}
