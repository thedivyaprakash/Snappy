export class ApiError extends Error{constructor(status,message){super(message);this.status=status}}
export async function api(path,opts={}){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
 const {signal,...options}=opts,abort=()=>controller.abort();
 signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 try{const r=await fetch('/api'+path,{credentials:'same-origin',cache:'no-store',...options,signal:controller.signal,headers:{...(opts.body&&typeof opts.body==='string'?{'Content-Type':'application/json'}:{}),...opts.headers}});
 if(!r.ok){let b;try{b=await r.json()}catch{}throw new ApiError(r.status,b?.error||'Request failed ('+r.status+')')}return await r.json()}
 catch(e){if(controller.signal.aborted&&!signal?.aborted)throw new ApiError(408,'Request timed out. Please retry.');throw e}
 finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
}
export async function settleLimited(items,action,limit=4){const results=[];let next=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length){const i=next++;try{results[i]={ok:true,item:items[i],value:await action(items[i])}}catch(error){results[i]={ok:false,item:items[i],error}}}}));return results}
export const post=(path,b={})=>api(path,{method:'POST',body:JSON.stringify(b)});
export const remove=(path,b)=>api(path,{method:'DELETE',...(b?{body:JSON.stringify(b)}:{})});
export const fmt=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':n>=1e3?(n/1e3).toFixed(1)+' KB':n+' B';
export const when=t=>t?new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—';
export const remaining=t=>{const h=Math.max(0,Math.ceil((t-Date.now())/3600000));return h>=24?Math.ceil(h/24)+'d left':h+'h left'};
