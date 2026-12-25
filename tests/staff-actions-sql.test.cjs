const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');const {PGlite}=require(process.env.PGLITE_MODULE);
test('067 migration: customer edits and audit are atomic, stale edits fail, message claims deduplicate',async()=>{
 const db=new PGlite();try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table customers(id uuid primary key default gen_random_uuid(),line_user_id text,full_name text,gender text,phone text,full_address text,birth_date date,lunar_birth_text text,zodiac text,birth_shichen text,updated_at timestamptz default now());
 create table bookings(id uuid primary key default gen_random_uuid(),customer_id uuid,booking_no text,created_at timestamptz default now(),expires_at timestamptz,payment_status text,status text,transfer_reported_at timestamptz,payment_provider_trade_no text,payment_provider_type text);
 insert into customers(full_name,gender) values('原名','女');insert into bookings(booking_no) values('B');`);
 await db.exec(fs.readFileSync('supabase/067_staff_actions_and_unpaid_reminders.sql','utf8'));
 const customer=(await db.query('select * from customers')).rows[0],fields=['full_name','gender','phone','full_address','birth_date','lunar_birth_text','zodiac','birth_shichen'],before=Object.fromEntries(fields.map(k=>[k,customer[k]])),after={...before,full_name:'新名'};
 await db.query('select staff_edit_customer($1,$2,$3)',[customer.id,before,after]);
 assert.equal((await db.query('select full_name from customers')).rows[0].full_name,'新名');assert.equal((await db.query('select count(*)::int n from customer_edit_audit')).rows[0].n,1);
 await assert.rejects(()=>db.query('select staff_edit_customer($1,$2,$3)',[customer.id,before,after]),/已變更/);
 const id=(await db.query('select id from bookings')).rows[0].id;
 assert.equal((await db.query("select * from claim_staff_message($1,'key')",[id])).rows.length,1);assert.equal((await db.query("select * from claim_staff_message($1,'key')",[id])).rows.length,0);
 await db.exec("update staff_message_jobs set status='sent',locked_until=null");assert.equal((await db.query("select * from claim_staff_message($1,'key')",[id])).rows.length,0);
 // Exercise the candidate SQL planner, not just function creation.
 await db.query('select * from unpaid_reminder_candidates()');
 }finally{await db.close()}
});
