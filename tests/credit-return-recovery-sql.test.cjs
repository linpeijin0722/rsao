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
 await db.exec(fs.readFileSync('supabase/063_credit_review_and_one_day_capacity.sql','utf8'));await db.exec('alter table bookings add column cancellation_reason text');await db.exec(fs.readFileSync('supabase/065_credit_return_recovery.sql','utf8'));return db;}


const rows=async(db,sql,args=[])=>(await db.query(sql,args)).rows;
sqlTest('late verified credit is preserved for manual review without reviving the expired booking',async()=>{const db=await setup();try{
 await db.exec("insert into bookings(booking_no,total_price,status,payment_status,cancellation_reason,expires_at) values('LATE',1800,'cancelled','failed','超過繳費期限','2026-12-22T08:00Z')");
 await rows(db,"select record_credit_payment_review('LATE','T1',1800,'CREDIT')");const b=(await rows(db,"select * from bookings where booking_no='LATE'"))[0];assert.equal(b.status,'cancelled');assert.equal(b.payment_status,'failed');assert.equal(b.payment_provider_trade_no,'T1');assert.equal((await rows(db,"select claim_credit_review_notice('LATE') as ok"))[0].ok,true);
 }finally{await db.close()}});
sqlTest('gateway confirmation keeps four digits reported before notification and duplicate callbacks remain safe',async()=>{const db=await setup();try{
 await db.exec("insert into bookings(booking_no,total_price,payment_method,payment_provider_type,transfer_account_last5,transfer_amount,transfer_reported_at) values('EARLY',1800,'credit_card','CREDIT_REPORTED','2795',1800,'2026-12-22T10:19Z')");
 await rows(db,"select record_credit_payment_review('EARLY','T2',1800,'CREDIT')");await rows(db,"select record_credit_payment_review('EARLY','T2',1800,'CREDIT')");
 const b=(await rows(db,"select * from bookings where booking_no='EARLY'"))[0];assert.equal(b.transfer_account_last5,'2795');assert.equal(b.transfer_reported_at.toISOString(),'2026-12-22T10:19:00.000Z');assert.equal(b.payment_status,'pending');assert.equal(b.payment_provider_type,'CREDIT');assert.equal((await rows(db,'select count(*)::int as n from credit_payment_reviews'))[0].n,1);
 }finally{await db.close()}});
sqlTest('explicit cancellation, amount mismatch and refunds still stop verified credit processing',async()=>{const db=await setup();try{
 await db.exec("insert into bookings(booking_no,total_price,status,payment_status,cancellation_reason) values('SELF',1800,'cancelled','failed','自行取消'),('REFUND',1800,'refunded','refunded',null),('AMOUNT',1800,'pending_payment','pending',null)");
 await assert.rejects(rows(db,"select record_credit_payment_review('SELF','TX',1800,'CREDIT')"),/取消或退款/);await assert.rejects(rows(db,"select record_credit_payment_review('REFUND','TX',1800,'CREDIT')"),/取消或退款/);await assert.rejects(rows(db,"select record_credit_payment_review('AMOUNT','TX',1,'CREDIT')"),/交易資料/);
 }finally{await db.close()}});
