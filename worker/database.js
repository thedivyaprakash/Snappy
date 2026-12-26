import postgres from 'postgres';
// Production uses Supabase PostgreSQL through Cloudflare Hyperdrive.
// Local emulator uses D1; both expose the same small prepared-statement interface.
export function pgQuery(raw){let q=raw;const ignore=/^INSERT OR IGNORE INTO /i.test(q);if(ignore)q=q.replace(/^INSERT OR IGNORE INTO /i,'INSERT INTO ')+' ON CONFLICT DO NOTHING';let n=0;q=q.replace(/\?/g,()=>'$'+(++n));return q}
export function database(env){if(env.APP_ENV==='local'){if(!env.DB)throw Error('Local DB missing');return {db:env.DB,close:async()=>{}}}
 if(!env.HYPERDRIVE?.connectionString)throw Error('Production PostgreSQL Hyperdrive binding missing');
 const sql=postgres(env.HYPERDRIVE.connectionString,{max:3,prepare:false,fetch_types:false,types:{bigint:{to:20,from:[20,1700],serialize:String,parse:Number}}});
 function stmt(raw,values=[]){return {raw,values,bind(...v){return stmt(raw,v)},async all(){return {results:Array.from(await sql.unsafe(pgQuery(raw),values))}},async first(){return (await sql.unsafe(pgQuery(raw),values))[0]||null},async run(){let result;if(/^INSERT OR IGNORE INTO uploads/i.test(raw)){result=await sql.begin(async tx=>{await tx.unsafe('SELECT pg_advisory_xact_lock(74392201)');return tx.unsafe(pgQuery(raw),values)})}else result=await sql.unsafe(pgQuery(raw),values);return {meta:{changes:result.count||0}}}}}
 return {db:{prepare:stmt,async batch(statements){return sql.begin(async tx=>{const out=[];for(const s of statements){const r=await tx.unsafe(pgQuery(s.raw),s.values);out.push({meta:{changes:r.count||0},results:Array.from(r)})}return out})}},close:()=>sql.end({timeout:1})}
}
