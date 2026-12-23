import {mergeReturnedBookings} from "./staff-pending";
export function mergeStaffBookingPages(current:any[],incoming:any[]){const changed=mergeReturnedBookings(current,incoming);return [...new Map([...current,...changed].map(row=>[row.id||row.booking_no,row])).values()]}
export async function loadStaffBookingsProgressively(options:{fetch:typeof fetch;signal?:AbortSignal;active:()=>boolean;onPage:(rows:any[],first:boolean)=>void;onPriorityPage?:(rows:any[])=>void;onPriorityComplete?:()=>void;onHistoryComplete?:()=>void;onMetadata:(data:any)=>void;onSync:(rows:any[])=>void;onProgress:(count:number)=>void;onComplete:()=>void;onBackgroundError:(message:string)=>void;onWarning:(message:string)=>void;refreshBookingNo?:string}){
 const read=async(params:Record<string,string>)=>{
  if(!options.active())throw Error('載入已更新');
  const controller=new AbortController(),abort=()=>controller.abort();options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)abort();
  const timer=setTimeout(()=>controller.abort(),25000);
  try{const response=await options.fetch('/api/staff/bookings?'+new URLSearchParams(params),{cache:'no-store',signal:controller.signal});const data=await response.json();if(!response.ok)throw Error(data.error||'預約讀取失敗');return data}
  catch(error){if(controller.signal.aborted&&!options.signal?.aborted)throw Error('資料讀取逾時，已顯示的訂單仍可處理，請重試載入');throw error}
  finally{clearTimeout(timer);options.signal?.removeEventListener('abort',abort)}
 };
 const first=await read({phase:'recent',offset:'0'});if(!options.active())return {background:Promise.resolve()};
 const ids=new Set<string>();const add=(data:any,initial=false)=>{if(!options.active())return;for(const row of data.bookings||[])if(row.id)ids.add(row.id);options.onPage(data.bookings||[],initial);options.onProgress(ids.size)};
 const priority=(data:any)=>{if(!options.active())return;for(const row of data.bookings||[])if(row.id)ids.add(row.id);options.onPriorityPage?.(data.bookings||[]);options.onProgress(ids.size)};
 add(first,true);
 const background=(async()=>{
  if(options.refreshBookingNo)add(await read({phase:'one',bookingNo:options.refreshBookingNo}));
  // A separate 14-day work queue must finish before any auxiliary or historical work.
  if(options.onPriorityPage){let page=await read({phase:'pending',offset:'0'});priority(page);const cutoff=page.pagination.cutoff;let offset=page.pagination.nextOffset;
   while(offset!==null&&offset!==undefined){page=await read({phase:'pending',cutoff,offset:String(offset)});priority(page);offset=page.pagination?.nextOffset;}
   offset=0;
   while(offset!==null&&offset!==undefined){page=await read({phase:'pending-special',cutoff,offset:String(offset)});priority(page);offset=page.pagination?.nextOffset;}
  }
  if(!options.active())return;options.onPriorityComplete?.();
  let offset=first.pagination?.nextOffset;
  while(offset!==null&&offset!==undefined){const page=await read({phase:'recent',cutoff:first.pagination.cutoff,offset:String(offset)});add(page);offset=page.pagination?.nextOffset;}
  // User directories load independently and cannot block the priority queue or history.
  const metadata=(async()=>{try{const result=await read({phase:'auxiliary'});if(options.active())options.onMetadata(result)}catch{if(options.active())options.onWarning('用戶輔助資料尚未完整，請稍後重新整理；預約仍會繼續載入')}})();
  offset=0;
  while(offset!==null&&offset!==undefined){const page=await read({phase:'history',cutoff:first.pagination.cutoff,offset:String(offset)});add(page);offset=page.pagination?.nextOffset;}
  if(!options.active())return;options.onHistoryComplete?.();
  await metadata;
  const allIds=[...ids];for(let index=0;index<allIds.length;index+=100){const result=await read({phase:'sync',ids:allIds.slice(index,index+100).join(',')});if(!options.active())return;options.onSync(result.bookings||[]);if(result.resultSyncWarning)options.onWarning(result.resultSyncWarning)}
  if(options.active())options.onComplete();
 })().catch(error=>{if(options.active()&&!options.signal?.aborted)options.onBackgroundError(error instanceof Error?error.message:'背景資料尚未完整，請重試')});
 return {background};
}
