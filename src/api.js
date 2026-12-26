export class ApiError extends Error{constructor(status,message){super(message);this.status=status}}
export async function api(path,opts={}){const r=await fetch('/api'+path,{credentials:'same-origin',cache:'no-store',...opts,headers:{...(opts.body&&typeof opts.body==='string'?{'Content-Type':'application/json'}:{}),...opts.headers}});if(!r.ok){let b;try{b=await r.json()}catch{}throw new ApiError(r.status,b?.error||'Request failed ('+r.status+')')}return r.json()}
export const post=(path,b={})=>api(path,{method:'POST',body:JSON.stringify(b)});
export const remove=(path,b)=>api(path,{method:'DELETE',...(b?{body:JSON.stringify(b)}:{})});
export const fmt=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':n>=1e3?(n/1e3).toFixed(1)+' KB':n+' B';
export const when=t=>t?new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—';
export const remaining=t=>{const h=Math.max(0,Math.ceil((t-Date.now())/3600000));return h>=24?Math.ceil(h/24)+'d left':h+'h left'};
