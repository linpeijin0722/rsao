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

const rows=async(db,sql,args=[])=>(await db.query(sql,args)).rows;
const status=async(db,at)=>(await rows(db,'select text_capacity_status($1) as s',[at]))[0].s;
sqlTest('oldest available batch is consumed first, today plus yesterday, and staff booking is exempt',async()=>{const db=await setup();try{
 await db.exec("update text_weekly_release_rules set enabled=false;update text_capacity_runtime set checked_at=now()+interval '1 day';insert into text_capacity_batches(release_at,capacity) values((((now() at time zone 'Asia/Taipei')::date-1)+time '15:00') at time zone 'Asia/Taipei',2),(((now() at time zone 'Asia/Taipei')::date+time '00:00') at time zone 'Asia/Taipei',4)");
 const before=(await rows(db,'select text_capacity_status() as s'))[0].s;assert.equal(before.remaining,6);
 await db.exec("insert into bookings(booking_no,consultation_method_id) select 'N'||n,'00000000-0000-0000-0000-000000000001' from generate_series(1,3)n");
 const counts=await rows(db,'select b.capacity,count(x.id)::int as n from text_capacity_batches b left join bookings x on x.text_capacity_batch_id=b.id group by b.capacity order by b.capacity');assert.deepEqual(counts,[{capacity:2,n:2},{capacity:4,n:1}]);
 assert.equal((await rows(db,'select text_capacity_status() as s'))[0].s.remaining,3);
 await db.exec("select set_config('app.staff_booking_insert','authorized',true);insert into bookings(booking_no,consultation_method_id,staff_created) values('STAFF','00000000-0000-0000-0000-000000000001',true)");assert.equal((await rows(db,'select text_capacity_status() as s'))[0].s.remaining,3);
 }finally{await db.close()}});
sqlTest('Taipei next-day end expires leftover; cross month and before release time stay correct',async()=>{const db=await setup();try{
 await db.exec("update text_weekly_release_rules set enabled=false;update text_capacity_runtime set checked_at='2027-01-10';insert into text_capacity_batches(release_at,capacity) values('2026-11-30T15:00:00+08:00',2),('2026-12-01T15:00:00+08:00',4)");
 assert.equal((await status(db,'2026-12-01T14:59:59+08:00')).remaining,2);assert.equal((await status(db,'2026-12-01T15:00:00+08:00')).remaining,6);
 assert.equal((await status(db,'2026-12-01T23:59:59+08:00')).remaining,6);assert.equal((await status(db,'2026-12-02T00:00:00+08:00')).remaining,4);
 assert.equal((await status(db,'2026-12-03T00:00:00+08:00')).available,false);
 }finally{await db.close()}});
sqlTest('valid credit callback stays unpaid; duplicate callback preserves reported digits and report time',async()=>{const db=await setup();try{
 await db.exec("insert into bookings(booking_no,total_price) values('C',1200)");
 const call=(trade='T',amount=1200)=>rows(db,"select record_credit_payment_review('C',$1,$2,'CREDIT') as ok",[trade,amount]);
 assert.equal((await call())[0].ok,true);
 let b=(await rows(db,"select * from bookings where booking_no='C'"))[0];assert.equal(b.payment_status,'pending');assert.equal(b.payment_method,'credit_card');assert.equal(b.expires_at,null);
 await db.exec("update bookings set transfer_account_last5='0123',transfer_reported_at='2026-12-01T04:00Z' where booking_no='C'");await call();b=(await rows(db,"select * from bookings where booking_no='C'"))[0];assert.equal(b.transfer_account_last5,'0123');assert.equal(b.transfer_reported_at.toISOString(),'2026-12-01T04:00:00.000Z');
 assert.equal((await rows(db,"select claim_credit_review_notice('C') as ok"))[0].ok,true);assert.equal((await rows(db,"select claim_credit_review_notice('C') as ok"))[0].ok,false);
 await assert.rejects(call('OTHER'),/不同刷卡交易/);await assert.rejects(call('T',1000),/交易資料/);
 await db.exec("update bookings set payment_status='paid' where booking_no='C'");assert.equal((await call())[0].ok,false);
 }finally{await db.close()}});
sqlTest('canceled and refunded callbacks cannot revive bookings; review table is unavailable to anon',async()=>{const db=await setup();try{
 await db.exec("insert into bookings(booking_no,total_price,status) values('X',1200,'cancelled')");await assert.rejects(rows(db,"select record_credit_payment_review('X','TX',1200,'CREDIT')"),/失效或取消/);
 await db.exec('set role anon');await assert.rejects(rows(db,'select * from credit_payment_reviews'),/permission denied/);
 }finally{await db.close()}});
