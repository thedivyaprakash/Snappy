// Run only after Supabase migration, using env vars locally. Nothing is deployed by this script.
import postgres from 'postgres';
const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,SUPABASE_DATABASE_URL,AUTH_EMAIL_DOMAIN,ADMIN_ID,ADMIN_NAME,ADMIN_PASSWORD}=process.env;
if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY||!SUPABASE_DATABASE_URL||!AUTH_EMAIL_DOMAIN||!ADMIN_ID||!ADMIN_NAME||!ADMIN_PASSWORD||ADMIN_PASSWORD.length<12||!/^[a-z0-9_-]{3,40}$/.test(ADMIN_ID))throw Error('Set the required environment variables. Administrator password must have 12+ characters.');
const sql=postgres(SUPABASE_DATABASE_URL,{max:1,ssl:'require',prepare:false});
try{
 if((await sql`select id from users where username=${ADMIN_ID}`).length)throw Error('Administrator already exists.');
 const resp=await fetch(SUPABASE_URL+'/auth/v1/admin/users',{method:'POST',headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+SUPABASE_SERVICE_ROLE_KEY,'content-type':'application/json'},body:JSON.stringify({email:ADMIN_ID+'@'+AUTH_EMAIL_DOMAIN,password:ADMIN_PASSWORD,email_confirm:true})});
 const data=await resp.json();if(!resp.ok)throw Error('Supabase rejected administrator creation.');
 try{await sql`insert into users(id,username,display_name,role,auth_id,created_at) values(${crypto.randomUUID()},${ADMIN_ID},${ADMIN_NAME},'admin',${data.id},${Date.now()})`}catch(e){await fetch(SUPABASE_URL+'/auth/v1/admin/users/'+data.id,{method:'DELETE',headers:{apikey:SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+SUPABASE_SERVICE_ROLE_KEY}});throw e}
 console.log('Administrator created successfully.');
}finally{await sql.end()}
