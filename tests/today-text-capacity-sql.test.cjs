const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');let PGlite;try{({PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite'))}catch{};const sqlTest=(name,fn)=>test(name,{skip:!PGlite},fn);
async function setup(){const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table consultation_methods(id uuid primary key,code text);create table booking_system_settings(id boolean primary key default true,bank_account_key text default 'cathay',updated_at timestamptz default now());
 create table bookings(id uuid primary key default gen_random_uuid(),booking_no text unique not null,customer_id uuid,consultation_method_id uuid,slot_start timestamptz,slot_end timestamptz,subtotal integer,total_price integer,payment_method text,payment_status text default 'pending',status text default 'pending_payment',expires_at timestamptz default now()+interval '1 day',created_at timestamptz default now());
 create table text_capacity_settings(id boolean primary key,enabled boolean,mode text,release_time time,monthly_limit integer,updated_at timestamptz default now());
 create table text_weekly_release_rules(weekday integer primary key,enabled boolean,release_count integer,updated_at timestamptz default now());
 create table text_capacity_date_overrides(release_date date primary key,release_count integer);
 grant all on consultation_methods,booking_system_settings,bookings,text_capacity_settings,text_weekly_release_rules,text_capacity_date_overrides to service_role;
 insert into consultation_methods values('00000000-0000-0000-0000-000000000001','text');insert into text_capacity_settings values(true,true,'monthly','15:00',9999,now());
 insert into text_weekly_release_rules select d,d=2,4,now() from generate_series(1,7) d;`);
 for(const file of ['058_bank_account_management.sql','059_text_capacity_and_staff_override.sql','060_independent_weekly_text_batches.sql'])await db.exec(fs.readFileSync('supabase/'+file,'utf8'));
 await db.exec(`alter table bookings add column payment_provider text,add column payment_provider_type text,add column payment_provider_trade_no text,add column collection_source text,add column transfer_status text,add column transfer_account_last5 text,add column transfer_reported_at timestamptz,add column transfer_amount numeric,add column transfer_time timestamptz,add column updated_at timestamptz default now();`);
 await db.exec(fs.readFileSync('supabase/063_credit_review_and_one_day_capacity.sql','utf8'));return db;}


const status=async db=>(await db.query('select text_capacity_status() s')).rows[0].s;
const save=async(db,capacity,enabled=true)=>(await db.query("select save_today_text_capacity((now() at time zone 'Asia/Taipei')::date,$1,$2) s",[enabled,capacity])).rows[0].s;
sqlTest('today override immediately replaces carryover, counts existing bookings, cancels safely and expires at midnight',async()=>{
 const db=await setup();try{
 await db.exec(fs.readFileSync('supabase/070_today_text_capacity_override.sql','utf8'));await db.exec(fs.readFileSync('supabase/070_today_text_capacity_override.sql','utf8'));
 await db.exec("update text_weekly_release_rules set enabled=false;update text_capacity_runtime set checked_at=now()+interval '2 days';insert into text_capacity_batches(release_at,capacity) values((((now() at time zone 'Asia/Taipei')::date-1)+time '15:00') at time zone 'Asia/Taipei',10),(((now() at time zone 'Asia/Taipei')::date+time '00:00') at time zone 'Asia/Taipei',4)");
 const weekly=JSON.stringify((await db.query('select * from text_weekly_release_rules order by weekday')).rows);
 await db.exec("insert into bookings(booking_no,consultation_method_id) select 'old'||n,'00000000-0000-0000-0000-000000000001' from generate_series(1,2)n");
 let s=await save(db,5);assert.equal(s.remaining,3);assert.equal(s.used,2);assert.equal(s.mode,'today');
 assert.equal((await save(db,5)).remaining,3);
 await db.exec("insert into bookings(booking_no,consultation_method_id) values('new','00000000-0000-0000-0000-000000000001')");assert.equal((await status(db)).remaining,2);
 s=await save(db,0);assert.equal(s.available,false);assert.equal(s.remaining,0);assert.equal((await db.query('select count(*)::int n from bookings')).rows[0].n,3);
 await assert.rejects(()=>db.exec("insert into bookings(booking_no,consultation_method_id) values('blocked','00000000-0000-0000-0000-000000000001')"),/額滿/);
 s=await save(db,0,false);assert.equal(s.remaining,11);assert.equal(s.mode,'weekly');
 assert.equal(JSON.stringify((await db.query('select * from text_weekly_release_rules order by weekday')).rows),weekly);
 await save(db,1);const next=(await db.query("select text_capacity_status((((now() at time zone 'Asia/Taipei')::date+1)+time '00:01') at time zone 'Asia/Taipei') s")).rows[0].s;assert.equal(next.mode,'weekly');assert.equal(next.remaining,4);
 await assert.rejects(()=>db.exec("select save_today_text_capacity((now() at time zone 'Asia/Taipei')::date-1,true,5)"),/日期已變更/);
 await db.exec('set role anon');await assert.rejects(()=>db.exec('select * from text_capacity_today_overrides'));await assert.rejects(()=>db.exec("select save_today_text_capacity((now() at time zone 'Asia/Taipei')::date,true,5)"));
 }finally{await db.close()}
});
sqlTest('override before weekly release does not suppress scheduled batch, and staff bookings remain exempt',async()=>{
 const db=await setup();try{await db.exec(fs.readFileSync('supabase/070_today_text_capacity_override.sql','utf8'));
 await db.exec("update text_weekly_release_rules set enabled=true,release_count=7;update text_capacity_runtime set checked_at=((now() at time zone 'Asia/Taipei')::date at time zone 'Asia/Taipei');update text_capacity_settings set release_time='23:59:59'");
 await save(db,2);await db.exec("select sync_text_capacity_batches((((now() at time zone 'Asia/Taipei')::date)+time '23:59:59') at time zone 'Asia/Taipei')");assert.equal((await db.query('select count(*)::int n from text_capacity_batches where not is_daily_override')).rows[0].n,1);assert.equal((await status(db)).remaining,2);
 await save(db,0);await db.exec("select set_config('app.staff_booking_insert','authorized',false);insert into bookings(booking_no,consultation_method_id,staff_created) values('staff','00000000-0000-0000-0000-000000000001',true)");assert.equal((await status(db)).used,0);
 }finally{await db.close()}
});
