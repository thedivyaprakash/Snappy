let dbp;
function db(){return dbp??=new Promise((res,rej)=>{const r=indexedDB.open('fieldrelay-queue',1);r.onupgradeneeded=()=>r.result.createObjectStore('queues');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
export async function loadQueue(user){const d=await db();return new Promise((res,rej)=>{const r=d.transaction('queues','readonly').objectStore('queues').get(user);r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error)})}
export async function saveQueue(user,rows){const d=await db();return new Promise((res,rej)=>{const tx=d.transaction('queues','readwrite');tx.objectStore('queues').put(rows,user);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}
