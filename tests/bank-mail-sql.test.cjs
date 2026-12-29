const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');const {PGlite}=require(process.env.PGLITE_MODULE);
async function seedSchema(db){await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create table bookings(id uuid primary key default gen_random_uuid(),booking_no text,created_at timestamptz default now()-interval '1 hour',expires_at timestamptz default now()+interval '1 day',payment_status text default 'pending',payment_method text default 'transfer',status text default 'pending_payment',transfer_status text default 'reported',transfer_account_last5 text default '08499',transfer_amount numeric default 1200,total_price numeric default 1200,bank_account_snapshot jsonb default '{"bank_code":"700","account_number":"24411234594631"}',transfer_time timestamptz default now(),transfer_reported_at timestamptz default now(),paid_at timestamptz,updated_at timestamptz,collection_source text,payment_provider text,payment_provider_type text,payment_notification_status text,payment_notification_error text,payment_notification_next_retry_at timestamptz,payment_notified_at timestamptz);`);}
test('Yahoo對帳真實SQL：預設只比對、唯一核帳、重播、防重複及例外保護',async()=>{
 const db=new PGlite();try{
 await seedSchema(db);
 await db.exec(fs.readFileSync('supabase/073_yahoo_bank_reconciliation.sql','utf8'));
 const access=(await db.query("select has_table_privilege('anon','bank_mail_receipts','select') a,has_function_privilege('authenticated','bank_mail_reconcile(uuid)','execute') f")).rows[0];assert.equal(access.a,false);assert.equal(access.f,false);
 const now=(await db.query('select now() n')).rows[0].n;
 const receipt=(i,extra={})=>({source_key:'s'+i,source_digest:'d'+i,sender:'bsnsnotify@mail.post.gov.tw',subject:'test',notice_no:String(i),message_id:'<'+i+'@test.post.gov.tw>',verified:true,parse_ok:true,receiver_account:'24411234594631',receiver_masked:'2441*****94631',sender_last5:'08499',sender_masked:'002888*****08499',amount:1200,bank_received_at:now,event_key:'e'+i,...extra});
 async function record(i,extra){return (await db.query('select bank_mail_record($1) id',[receipt(i,extra)])).rows[0].id}
 async function reconcile(id){return (await db.query('select bank_mail_reconcile($1) r',[id])).rows[0].r}
 async function state(id){return (await db.query('select state from bank_mail_receipts where id=$1',[id])).rows[0].state}
 await db.exec("insert into bookings(booking_no) values('ONE')");const id=await record(1);
 assert.equal((await reconcile(id)).confirmed,false);assert.equal(await state(id),'matched');assert.equal((await db.query('select payment_status from bookings')).rows[0].payment_status,'pending');
 await db.exec("update bank_mail_settings set enabled=true,mode='auto'");assert.equal((await reconcile(id)).confirmed,true);assert.equal(await state(id),'confirmed');assert.equal((await reconcile(id)).confirmed,false);assert.equal(await record(1),id);
 const dup=await record(2,{notice_no:'1',event_key:'e1'});assert.equal(await state(dup),'duplicate');assert.equal((await reconcile(dup)).confirmed,false);
 await db.exec("delete from bookings where false;insert into bookings(booking_no) values('TWO'),('THREE')");const ambiguous=await record(3);assert.equal((await reconcile(ambiguous)).confirmed,false);assert.equal(await state(ambiguous),'ambiguous');
 await db.exec("update bookings set status='cancelled' where booking_no in ('TWO','THREE')");const late=await record(4);await reconcile(late);assert.equal(await state(late),'late');
 await db.exec("update bookings set status='pending_payment',payment_method='credit_card' where booking_no='TWO'");const card=await record(5);await reconcile(card);assert.notEqual(await state(card),'confirmed');
 await db.exec("update bookings set payment_method='transfer',bank_account_snapshot='{}' where booking_no='TWO'");const wrongBank=await record(6);await reconcile(wrongBank);assert.notEqual(await state(wrongBank),'confirmed');
 const unverified=await record(7,{verified:false});assert.equal(await state(unverified),'unverified');assert.equal((await reconcile(unverified)).confirmed,false);
 const a=await record(8,{event_key:'same'}),b=await record(9,{event_key:'same'});assert.equal(await state(a),'ambiguous');assert.equal(await state(b),'ambiguous');
 // 入帳先到、用戶稍後才回填，下一輪可重新配對。
 const later=await record(10);await reconcile(later);assert.notEqual(await state(later),'confirmed');
 await db.exec("insert into bookings(booking_no) values('LATER')");assert.equal((await reconcile(later)).confirmed,true);
 await db.exec("insert into bookings(booking_no,transfer_account_last5,transfer_amount,total_price) values('OTHER','00001',1500,1500)");
 for(const [n,changes] of [[11,{sender_last5:'00001',amount:1400}],[12,{sender_last5:'00001',amount:1500,receiver_account:'24411234594632'}],[13,{sender_last5:'00001',amount:1500,bank_received_at:'2020-01-01T00:00:00Z'}]])assert.equal((await reconcile(await record(n,changes))).confirmed,false);
 await db.exec("update bookings set expires_at=now()-interval '1 minute' where booking_no='OTHER'");assert.equal((await reconcile(await record(14,{sender_last5:'00001',amount:1500}))).confirmed,false);
 const claim=(await db.query("select bank_mail_claim(true,'mail') r")).rows[0].r;assert.ok(claim.token);assert.equal((await db.query("select bank_mail_claim(true,'mail') r")).rows[0].r,null);
 assert.equal((await db.query("select count(*)::int n from bookings where payment_status='paid'")).rows[0].n,2);
 }finally{await db.close()}
});

test('075更新：前60分鐘／後5分鐘含邊界、超界不核帳、跨午夜核對銀行日期、既有設定保持',async()=>{
 const db=new PGlite();try{
 await seedSchema(db);await db.exec(fs.readFileSync('supabase/073_yahoo_bank_reconciliation.sql','utf8'));
 await db.exec("update bank_mail_settings set enabled=true,mode='auto',poll_minutes=30,revision=7");
 await db.exec(fs.readFileSync('supabase/075_postal_bank_match_time_window.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/075_postal_bank_match_time_window.sql','utf8'));
 const cfg=(await db.query('select * from bank_mail_settings')).rows[0];assert.equal(cfg.enabled,true);assert.equal(cfg.mode,'auto');assert.equal(cfg.poll_minutes,30);assert.equal(cfg.revision,7);
 const now=new Date((await db.query('select now() n')).rows[0].n),report=new Date(now.toISOString().slice(0,10)+'T04:00:00Z');
 const cases=[[-60*60000,true],[-60*60000-1,false],[5*60000,true],[5*60000+1,false],[-5*60000,true],[-30*60000,true]];
 for(let i=0;i<cases.length;i++){
  const [delta,expected]=cases[i],bank=new Date(report.getTime()+delta),digits=String(10000+i);
  await db.query("insert into bookings(booking_no,created_at,transfer_reported_at,transfer_time,transfer_account_last5) values($1,$2,$3,$4,$5)",['BOUND'+i,new Date(report.getTime()-7200000).toISOString(),report.toISOString(),bank.toISOString(),digits]);
  const payload={source_key:'bound'+i,notice_no:'bound'+i,message_id:'<bound'+i+'@test.post.gov.tw>',verified:true,parse_ok:true,receiver_account:'24411234594631',sender_last5:digits,amount:1200,bank_received_at:bank.toISOString(),event_key:'bound'+i};
  const id=(await db.query('select bank_mail_record($1) id',[payload])).rows[0].id;
  assert.equal((await db.query('select bank_mail_reconcile($1) r',[id])).rows[0].r.confirmed,expected,'offset '+delta);
 }
 // 跨午夜：回報在00:10，銀行入帳23:40；用戶填寫的匯款日期須仍對應前一天。
 const midnight=new Date(now.toISOString().slice(0,10)+'T00:10:00+08:00'),bank=new Date(midnight.getTime()-30*60000);
 await db.query("insert into bookings(booking_no,created_at,transfer_reported_at,transfer_time,transfer_account_last5) values('MIDNIGHT',$1,$2,$3,'20000')",[new Date(midnight.getTime()-7200000).toISOString(),midnight.toISOString(),bank.toISOString()]);
 const id=(await db.query('select bank_mail_record($1) id',[{source_key:'midnight',notice_no:'midnight',message_id:'<midnight@test.post.gov.tw>',verified:true,parse_ok:true,receiver_account:'24411234594631',sender_last5:'20000',amount:1200,bank_received_at:bank.toISOString(),event_key:'midnight'}])).rows[0].id;
 assert.equal((await db.query('select bank_mail_reconcile($1) r',[id])).rows[0].r.confirmed,true);
 }finally{await db.close()}
});
