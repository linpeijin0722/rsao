import {ImapFlow} from 'imapflow';
import {adminSupabase} from '@/lib/supabase';
import {POSTAL_SENDER,bankMailDigest,parsePostalBankMail} from '@/lib/postal-bank-mail';
import {syncBookingCalendar} from '@/lib/google-calendar';
import {sendPaidBookingNotification} from '@/lib/payment-notification';

export function bankMailConfig(){
 const user=(process.env.YAHOO_IMAP_USER||'').trim(),password=(process.env.YAHOO_IMAP_APP_PASSWORD||'').replace(/\s/g,''),account=(process.env.BANK_MAIL_RECEIVER_ACCOUNT||'').trim(),folder=(process.env.YAHOO_IMAP_FOLDER||'INBOX').trim();
 if(process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production')throw Error('Yahoo收信僅可在正式環境執行');
 if(!user||!password||!/^\d{10,20}$/.test(account))throw Error('請先設定Yahoo信箱、應用程式密碼及完整郵局收款帳號');
 return {user,password,account,folder};
}
function clientFor(config:ReturnType<typeof bankMailConfig>){
 const client=new ImapFlow({host:'imap.mail.yahoo.com',port:993,secure:true,auth:{user:config.user,pass:config.password},logger:false,disableAutoIdle:true,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,tls:{rejectUnauthorized:true}});
 client.on('error',()=>{});return client;
}
async function close(client:ImapFlow){try{await client.logout()}catch{client.close()}}
export async function testBankMailConnection(){
 const config=bankMailConfig(),client=clientFor(config);
 try{await client.connect();const lock=await client.getMailboxLock(config.folder,{readOnly:true});lock.release();return {ok:true,message:'Yahoo連線成功；未變更信件或訂單'}}
 catch{throw Error('Yahoo連線失敗，請確認應用程式密碼、信件匣名稱及帳號設定')}
 finally{await close(client)}
}
function checked(result:any){if(result.error)throw Error('對帳資料庫操作失敗，請確認073更新已執行');return result.data}
export async function syncBankMail(force=false){
 const config=bankMailConfig(),db=adminSupabase(),mailboxKey=bankMailDigest(`${config.user.toLowerCase()}|${config.folder}|${config.account}`),claim=checked(await db.rpc('bank_mail_claim',{p_force:force,p_mailbox_key:mailboxKey}));
 if(!claim)return {ok:true,skipped:true,message:'尚未到檢查時間，或另一個收信工作進行中'};
 const client=clientFor(config),deadline=Date.now()+40000;let read=0,confirmed=0,error:string|null=null;
 try{
  await client.connect();const lock=await client.getMailboxLock(config.folder,{readOnly:true});
  try{
   if(!client.mailbox)throw Error('mailbox');const validity=String(client.mailbox.uidValidity),same=validity===claim.uid_validity,last=same?Number(claim.last_uid):0;
   checked(await db.from('bank_mail_state').update({uid_validity:validity,last_uid:last}).eq('id',true).eq('lock_token',claim.token));
   const found=await client.search(last?{from:POSTAL_SENDER,uid:`${last+1}:*`}:{from:POSTAL_SENDER,since:new Date(Date.now()-3*86400000)},{uid:true});
   const ids=(found||[]).filter(uid=>uid>last).sort((a,b)=>a-b).slice(0,10);
   for(const uid of ids){
    if(Date.now()>deadline)break;
    const mail=await client.fetchOne(uid,{source:{start:0,maxLength:262145},size:true},{uid:true});if(!mail||!mail.source)throw Error('fetch');
    const parsed=await parsePostalBankMail(mail.source,{sourceKey:`${mailboxKey}:${validity}:${uid}`,receiverAccount:config.account,mailboxUser:config.user});
    checked(await db.rpc('bank_mail_record',{p:parsed}));
    checked(await db.from('bank_mail_state').update({last_uid:uid}).eq('id',true).eq('lock_token',claim.token));read++;
   }
  }finally{lock.release()}
  // 先保存整批通知再配對，並重新檢查較早收到、但用戶稍後才回填的入帳。
  const pending=checked(await db.from('bank_mail_receipts').select('id').in('state',['unmatched','matched','late']).gte('imported_at',new Date(Date.now()-7*86400000).toISOString()).order('last_checked_at',{ascending:true,nullsFirst:true}).limit(100))||[];
  for(const receipt of pending){if(Date.now()>deadline)break;const result=checked(await db.rpc('bank_mail_reconcile',{p_id:receipt.id}));if(result?.confirmed)confirmed++}
  const effects=checked(await db.from('bank_mail_receipts').select('id,booking_id,effect_attempts').eq('effects_pending',true).lt('effect_attempts',10).order('imported_at').limit(3))||[];
  for(const receipt of effects){
   if(Date.now()>deadline-8000)break;
   const booking=checked(await db.from('bookings').select('booking_no').eq('id',receipt.booking_id).single());let ok=false;
   let calendarOK=false,notificationOK=false;
   try{await syncBookingCalendar(booking.booking_no);calendarOK=true}catch{}
   try{const sent=await sendPaidBookingNotification(booking.booking_no,process.env.NEXT_PUBLIC_SITE_URL||'https://rsao-virid.vercel.app');notificationOK=Boolean(sent.sent||sent.skipped)}catch{}
   ok=calendarOK&&notificationOK;
   checked(await db.from('bank_mail_receipts').update({effects_pending:!ok,effect_attempts:receipt.effect_attempts+1,last_effect_error:ok?null:'款項已核帳；行事曆或通知等待重試，請另行核對'}).eq('id',receipt.id));
  }
 }catch{error='收信或對帳未完成，請確認Yahoo連線與資料庫更新；已保存的通知不會重複核帳'}
 finally{await close(client);checked(await db.from('bank_mail_state').update({lock_token:null,locked_until:null,last_finished_at:new Date().toISOString(),last_error:error,last_read_count:read,last_confirmed_count:confirmed}).eq('id',true).eq('lock_token',claim.token))}
 return {ok:!error,read,confirmed,...(error?{error}:{})};
}
