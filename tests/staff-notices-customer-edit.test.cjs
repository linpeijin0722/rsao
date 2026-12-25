const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,mocks={}){const c={exports:{},require:n=>{if(n in mocks)return mocks[n];throw Error(n)},Date,Intl,process:{env:{LINE_MESSAGING_CHANNEL_ACCESS_TOKEN:'mock'}},fetch:async()=>{throw Error('Real network forbidden')},AbortSignal};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,c);return c.exports}
const helper=load('lib/unpaid-reminder.ts'),at=s=>Date.parse(s+'+08:00');
test('five-hour reminder respects Taipei night boundaries and deferred 09:40',()=>{
 for(const [created,due] of [['2026-12-22T16:39:00','2026-12-22T21:39:00'],['2026-12-22T16:40:00','2026-12-23T09:40:00'],['2026-12-22T18:00:00','2026-12-23T09:40:00'],['2026-12-22T02:30:00','2026-12-22T09:40:00'],['2026-12-22T03:00:00','2026-12-22T08:00:00']])assert.equal(helper.unpaidReminderDue(created+'+08:00'),at(due));
 assert.equal(helper.reminderQuiet(at('2026-12-22T21:40:00')),true);assert.equal(helper.reminderQuiet(at('2026-12-22T08:00:00')),false);
});
test('paid, expired, canceled and reported proof orders cannot receive unpaid reminders',()=>{
 const now=at('2026-12-22T15:00:00'),b={status:'pending_payment',payment_status:'pending',created_at:'2026-12-22T09:00:00+08:00',expires_at:'2026-12-23T09:00:00+08:00'};
 assert.equal(helper.canRemindUnpaid(b,now),true);
 for(const patch of [{status:'cancelled'},{payment_status:'paid'},{payment_status:'failed'},{transfer_reported_at:'yes'},{payment_provider_trade_no:'paid'},{payment_provider_type:'CREDIT_REPORTED'},{expires_at:'2026-12-22T14:59:00+08:00'}])assert.equal(helper.canRemindUnpaid({...b,...patch},now),false);
});
const json={json:(body,opts)=>({body,status:opts?.status||200})};
const lunar=load('lib/lunar-profile.ts');
function customerApi(body,authorized=true){let writes=0,payload;return {get writes(){return writes},get payload(){return payload},run:()=>load('app/api/staff/customer/route.ts',{'next/server':{NextResponse:json},'next/headers':{cookies:async()=>({get:()=>({value:'mock'})})},'@/lib/admin-session':{isAdminSession:()=>authorized},'@/lib/supabase':{adminSupabase:()=>({rpc:async(name,p)=>{writes++;payload=p;return {data:{...p.p_after,line_user_id:'SECRET'}}}})},'@/lib/lunar-profile':lunar}).POST({json:async()=>body})}}
test('customer editing requires staff auth, unlock, second confirmation and valid dates',async()=>{
 const body={id:'id',unlock:'修改',confirm:true,before:{},profile:{full_name:'測試',gender:'女',birth_date:'1990-02-20',phone:'0900000000'}};
 for(const [input,auth] of [[body,false],[{...body,unlock:'x'},true],[{...body,confirm:false},true],[{...body,profile:{...body.profile,birth_date:'1990-02-30'}},true]]){const api=customerApi(input,auth);assert.ok((await api.run()).status>=400);assert.equal(api.writes,0)}
 const api=customerApi({...body,profile:{...body.profile,line_user_id:'cannot-write',lunar_birth_text:'wrong',zodiac:'wrong'}}),result=await api.run();assert.equal(result.status,200);assert.equal(api.payload.p_after.line_user_id,undefined);assert.equal(result.body.profile.line_user_id,undefined);assert.equal(api.payload.p_after.zodiac,lunar.lunarProfile(body.profile.birth_date).zodiac);
});
test('LINE job uses a stable retry UUID and never calls LINE for an existing successful claim',async()=>{
 let sent=0;const job={id:'00000000-0000-0000-0000-000000000001'},updates=[];
 const db={rpc:async()=>({data:sent?[]:[job]}),from:()=>({update:v=>({eq:async()=>{updates.push(v);return {}}})})};
 // The transport is replaced before evaluation: no real LINE traffic.
 const context={exports:{},require:()=>({adminSupabase:()=>db}),process:{env:{LINE_MESSAGING_CHANNEL_ACCESS_TOKEN:'mock'}},Date,AbortSignal,fetch:async(url,options)=>{assert.equal(options.headers['X-Line-Retry-Key'],job.id);sent++;return {ok:true}}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/staff-message-job.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,context);
 assert.equal((await context.exports.sendStaffMessage('b','key','uid',[])).sent,true);assert.equal((await context.exports.sendStaffMessage('b','key','uid',[])).alreadyQueued,true);assert.equal(sent,1);assert.equal(updates[0].status,'sent');
});
async function actionRun(action,body,booking){
 const source=fs.readFileSync('app/api/staff/bookings/route.ts','utf8'),start=source.indexOf(`  if(action===\"${action}\"){`),end=source.indexOf(action==='resend_payment'?'  if (action !== "mark_paid")':'  if(action==="resend_payment"){',start),updates=[],sent=[];
 const chain={select(){return chain},eq(){return chain},is(){return chain},update(data){updates.push(data);return chain},single:async()=>({data:booking}),then(resolve){resolve({data:[{id:booking.id}]})}};
 const c={NextResponse:json,body,action,bookingNo:'B',adminSupabase:()=>({from:()=>chain}),process:{env:{}},request:{nextUrl:{origin:'https://example.com'}},Date,pushLineFlex:async(...args)=>sent.push(args),bookingStatusFlex:x=>x,sendStaffMessage:async(...args)=>{sent.push(args);return {sent:true}}};
 const result=await vm.runInNewContext(ts.transpileModule('(async()=>{'+source.slice(start,end)+'})()',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,c);return {result,updates,sent};
}
test('resend uses chosen deadline, refuses expired original, and never asks reported/paid orders to pay again',async()=>{
 const booking={id:'b',booking_no:'B',status:'pending_payment',payment_status:'pending',expires_at:new Date(Date.now()+3600000).toISOString(),customers:{line_user_id:'uid'},booking_details:[]};
 const original=await actionRun('resend_payment',{deadlineMode:'original'},booking);assert.equal(original.result.status,200);assert.equal(original.updates.length,0);assert.equal(original.sent[0][2].expiresAt,booking.expires_at);
 const renewed=await actionRun('resend_payment',{deadlineMode:'renew12'},booking);assert.equal((await actionRun('resend_payment',{deadlineMode:'renew12'},{...booking,expires_at:'2000-01-01'})).result.status,409);assert.equal(renewed.updates.length,1);assert.ok(Date.parse(renewed.updates[0].expires_at)>Date.now()+11*3600000);
 for(const patch of [{expires_at:'2000-01-01'},{payment_status:'paid'},{transfer_reported_at:'yes'},{payment_provider_type:'CREDIT_REPORTED'},{status:'cancelled'}]){const x=await actionRun('resend_payment',{deadlineMode:'original'},{...booking,...patch});assert.ok(x.result.status>=400);assert.equal(x.sent.length,0);assert.equal(x.updates.length,0)}
});
test('missing-transfer notice uses actual five digits, is confirmed, and never changes booking/payment state',async()=>{
 const booking={id:'b',payment_method:'transfer',payment_status:'pending',transfer_status:'reported',transfer_reported_at:'now',transfer_account_last5:'01234',customers:{line_user_id:'uid'}};
 const x=await actionRun('missing_transfer_proof',{confirm:true},booking);assert.equal(x.result.status,200);assert.equal(x.updates.length,0);assert.match(x.sent[0][3][0].text,/（01234）/);assert.doesNotMatch(x.sent[0][3][0].text,/XXXXX/);
 for(const patch of [{payment_method:'credit_card'},{transfer_account_last5:''},{payment_status:'paid'}]){const y=await actionRun('missing_transfer_proof',{confirm:true},{...booking,...patch});assert.ok(y.result.status>=400);assert.equal(y.sent.length,0)}
});
