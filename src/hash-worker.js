import {createSHA256} from 'hash-wasm';
self.onmessage=async e=>{try{const f=e.data,h=await createSHA256();for(let p=0;p<f.size;p+=4*1024*1024){h.update(new Uint8Array(await f.slice(p,p+4*1024*1024).arrayBuffer()));self.postMessage({progress:Math.min(1,(p+4*1024*1024)/f.size)})}self.postMessage({hash:h.digest('hex')})}catch(e){self.postMessage({error:e.message})}}
