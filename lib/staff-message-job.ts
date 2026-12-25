import {adminSupabase} from '@/lib/supabase';
export async function sendStaffMessage(bookingId:string,key:string,uid:string,messages:any[]){
 if(!uid||uid.startsWith('WEB_'))throw Error('此用戶沒有可傳送的 LINE 帳號');
 const db=adminSupabase(),claim=await db.rpc('claim_staff_message',{p_booking_id:bookingId,p_key:key});
 if(claim.error)throw Error('通知紀錄尚未就緒，請先執行067資料庫更新');
 const job=claim.data?.[0];if(!job)return {sent:false,alreadyQueued:true};
 try{
  const token=process.env.LINE_MESSAGING_CHANNEL_ACCESS_TOKEN;if(!token)throw Error('尚未設定 LINE 通知');
  const response=await fetch('https://api.line.me/v2/bot/message/push',{method:'POST',headers:{Authorization:`Bearer ${token}`,'content-type':'application/json','X-Line-Retry-Key':job.id},body:JSON.stringify({to:uid,messages}),signal:AbortSignal.timeout(15000)});
  if(!response.ok&&!(response.status===409&&response.headers.get('x-line-accepted-request-id')))throw Error(`LINE 發送失敗（${response.status}）`);
  const saved=await db.from('staff_message_jobs').update({status:'sent',sent_at:new Date().toISOString(),locked_until:null,last_error:null}).eq('id',job.id);
  if(saved.error)throw Error('LINE 已接受訊息，紀錄更新待重試');
  return {sent:true};
 }catch(error){await db.from('staff_message_jobs').update({status:'failed',last_error:error instanceof Error?error.message:'發送失敗',locked_until:new Date(Date.now()+5*60000).toISOString()}).eq('id',job.id);throw error;}
}
