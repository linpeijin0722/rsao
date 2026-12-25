/** Only night-delayed reminders move to 09:40; normal 08:00–21:39 sends remain allowed. */
export function unpaidReminderDue(createdAt:string){
 const due=Date.parse(createdAt)+5*3600000;
 const local=new Date(due+8*3600000),minutes=local.getUTCHours()*60+local.getUTCMinutes();
 if(minutes>=1300||minutes<480){if(minutes>=1300)local.setUTCDate(local.getUTCDate()+1);local.setUTCHours(9,40,0,0);return local.getTime()-8*3600000;}
 return due;
}
export function reminderQuiet(now:number){const date=new Date(now+8*3600000),minutes=date.getUTCHours()*60+date.getUTCMinutes();return minutes>=1300||minutes<480;}
export function canRemindUnpaid(booking:any,now=Date.now()){
 return booking.status==='pending_payment'&&booking.payment_status==='pending'&&!booking.transfer_reported_at&&!booking.payment_provider_trade_no&&booking.payment_provider_type!=='CREDIT_REPORTED'&&Date.parse(booking.expires_at)>now&&unpaidReminderDue(booking.created_at)<=now&&!reminderQuiet(now);
}
