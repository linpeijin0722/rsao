const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
let PGlite;try{({PGlite}=require(process.env.PGLITE_MODULE||'@electric-sql/pglite'))}catch{}
test('real SQL: weekly releases, expired records, overrides and service-only staff bypass',{skip:!PGlite},async()=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table consultation_methods(id uuid primary key,code text);
 create table booking_system_settings(id boolean primary key default true,bank_account_key text default 'cathay',updated_at timestamptz default now());
 create table bookings(id uuid primary key default gen_random_uuid(),booking_no text unique not null,customer_id uuid,consultation_method_id uuid,slot_start timestamptz,slot_end timestamptz,subtotal integer,total_price integer,payment_method text,payment_status text,status text,expires_at timestamptz,created_at timestamptz default now());
 create table text_capacity_settings(id boolean primary key,enabled boolean,mode text,release_time time,monthly_limit integer);
 create table text_weekly_release_rules(weekday integer primary key,enabled boolean,release_count integer);
 create table text_capacity_date_overrides(release_date date primary key,release_count integer);
 grant all on consultation_methods,booking_system_settings,bookings,text_capacity_settings,text_weekly_release_rules,text_capacity_date_overrides to service_role;
 insert into consultation_methods values('00000000-0000-0000-0000-000000000001','text');
 insert into text_capacity_settings values(true,true,'weekly','15:00',null);
 insert into text_weekly_release_rules values(6,true,2);`);
 await db.exec(fs.readFileSync('supabase/058_bank_account_management.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/059_text_capacity_and_staff_override.sql','utf8'));
 const query=async(sql,params=[])=>(await db.query(sql,params)).rows;
 const status=async(at='2026-11-21T07:00:00Z')=>(await query('select text_capacity_status($1) as s',[at]))[0].s;
 assert.equal((await status('2026-11-21T06:59:59Z')).released,4);
 assert.equal((await status()).released,6);
 await db.exec(`alter table bookings disable trigger enforce_text_capacity_trigger;
 insert into bookings(booking_no,consultation_method_id,payment_status,status,created_at) select 'PAID-'||n,'00000000-0000-0000-0000-000000000001','paid','confirmed','2026-11-10T01:00:00Z' from generate_series(1,6) n;
 insert into bookings(booking_no,consultation_method_id,payment_status,status,expires_at,created_at) values
 ('EXPIRED','00000000-0000-0000-0000-000000000001','pending','pending_payment','2026-11-20T01:00:00Z','2026-11-10T01:00:00Z'),
 ('REFUNDED','00000000-0000-0000-0000-000000000001','refunded','refunded',null,'2026-11-10T01:00:00Z'),
 ('CANCELLED','00000000-0000-0000-0000-000000000001','pending','cancelled',null,'2026-11-10T01:00:00Z');
 alter table bookings enable trigger enforce_text_capacity_trigger;`);
 assert.equal((await status()).used,6);assert.equal((await status()).available,false);
 await db.exec('update text_weekly_release_rules set release_count=3');
 assert.equal((await status()).remaining,3);assert.equal((await status()).available,true);
 await db.exec("insert into text_capacity_date_overrides values('2026-11-21',0)");
 assert.equal((await status()).released,6);
 await db.exec("delete from text_capacity_date_overrides;update text_capacity_settings set mode='monthly',monthly_limit=30");
 assert.equal((await status()).released,21);
 await db.exec('update text_capacity_settings set monthly_limit=null');assert.equal((await status()).unlimited,true);
 await db.exec("update text_capacity_settings set enabled=false;set role service_role");
 await assert.rejects(query("insert into bookings(booking_no,consultation_method_id) values('PUBLIC','00000000-0000-0000-0000-000000000001')"),/額滿/);
 const booking={booking_no:'STAFF',customer_id:'00000000-0000-0000-0000-000000000002',consultation_method_id:'00000000-0000-0000-0000-000000000001',subtotal:1000,total_price:1000,payment_method:'credit_card',expires_at:'2027-01-01T00:00:00Z'};
 assert.equal((await query('select * from create_staff_manual_booking($1)',[booking])).length,1);
 assert.equal((await query("select staff_created,bank_account_snapshot from bookings where booking_no='STAFF'"))[0].staff_created,true);
 assert.ok((await query("select bank_account_snapshot from bookings where booking_no='STAFF'"))[0].bank_account_snapshot);
 await db.exec("update bookings set created_at='2026-11-21T00:00:00Z' where booking_no='STAFF'");assert.equal((await status()).used,6);
 await assert.rejects(query("insert into bookings(booking_no,consultation_method_id,staff_created) values('SPOOF','00000000-0000-0000-0000-000000000001',true)"),/只能由後台/);
 await assert.rejects(query("insert into bookings(booking_no,consultation_method_id) values('AFTER-STAFF','00000000-0000-0000-0000-000000000001')"),/額滿/);
 await db.exec('reset role;set role anon');await assert.rejects(query('select * from create_staff_manual_booking($1)',[{...booking,booking_no:'ANON'}]),/permission denied/);
 await assert.rejects(query('select text_capacity_status()'),/permission denied/);
 await db.exec('reset role;set role authenticated');await assert.rejects(query('select * from create_staff_manual_booking($1)',[{...booking,booking_no:'USER'}]),/permission denied/);
 await db.close();
});
