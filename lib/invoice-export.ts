import {revenueTestBooking} from './monthly-revenue';
import {profileEmail} from './profile-email';
export type InvoiceFilters={from:string;to:string;methods:string[];dateBasis:'payment'|'created';includeExported:boolean};
export type InvoiceRow={bookingId:string;bookingNo:string;date:string;method:string;cells:(string|number)[]};
export function invoiceFilters(raw:any):InvoiceFilters{
 if(!raw||typeof raw!=="object")throw Error("請設定匯出條件");
 const date=(value:any)=>{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('請選擇有效日期');const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value||value<'2000-01-01'||value>'2100-12-31')throw Error('請選擇有效日期');return value};
 const from=date(raw.from),to=date(raw.to);if(from>to)throw Error('結束日期不能早於開始日期');
 if(!Array.isArray(raw.methods)||!raw.methods.length||raw.methods.some((m:any)=>!['text','video'].includes(m)))throw Error('請至少勾選一種預約');
 if(!['payment','created'].includes(raw.dateBasis)||typeof raw.includeExported!=='boolean')throw Error('匯出條件錯誤');
 return {from,to,methods:[...new Set(raw.methods)] as string[],dateBasis:raw.dateBasis,includeExported:raw.includeExported};
}
export function invoiceRange(filters:InvoiceFilters){return {start:new Date(filters.from+'T00:00:00+08:00').toISOString(),end:new Date(Date.parse(filters.to+'T00:00:00+08:00')+86400000).toISOString()}}
export function prepareInvoiceRows(bookings:any[],filters:InvoiceFilters,exported:Set<string>){
 const rows:InvoiceRow[]=[],issues:{bookingNo:string;reason:string}[]=[];let alreadyExported=0,excluded=0,missingEmail=0,legacyDates=0;const seen=new Set<string>();const {start,end}=invoiceRange(filters);
 for(const b of bookings){if(seen.has(b.id))continue;seen.add(b.id);
  const customer=Array.isArray(b.customers)?b.customers[0]:b.customers,method=Array.isArray(b.consultation_methods)?b.consultation_methods[0]:b.consultation_methods;
  if(b.payment_status!=='paid'||['cancelled','canceled','expired','refunded'].includes(b.status)||revenueTestBooking(b)||!filters.methods.includes(method?.code)){excluded++;continue}
  const stamp=filters.dateBasis==='created'?b.created_at:b.transfer_reported_at||b.paid_at||b.created_at,time=Date.parse(stamp);if(!Number.isFinite(time)||time<Date.parse(start)||time>=Date.parse(end))continue;
  if(!filters.includeExported&&exported.has(b.id)){alreadyExported++;continue}
  const fail=(reason:string)=>issues.push({bookingNo:String(b.booking_no||''),reason});
  if(!b.id||!b.booking_no||!customer?.full_name?.trim()){fail('缺少訂單編號或買方姓名');continue}
  const amount=Number(b.total_price);if(!Number.isFinite(amount)||amount<=0||!Number.isSafeInteger(Math.round(amount*100))||Math.abs(amount*100-Math.round(amount*100))>0.00001){fail('訂單金額須大於0，且最多兩位小數');continue}
  let email:string|null;try{email=profileEmail(customer.email)}catch{fail('信箱格式不正確');continue}
  const phone=String(customer.phone||'').trim();if(!phone&&!email){fail('缺少電話及信箱，請先補齊聯絡資料');continue}
  if(!email)missingEmail++;if(filters.dateBasis==='payment'&&!b.transfer_reported_at&&!b.paid_at)legacyDates++;
  const mobile=phone.replace(/[\s()-]/g,'').replace(/^\+8860?/,'0'),carrier=email||(/^09\d{8}$/.test(mobile)?'a'+mobile:'rsao_'+String(customer.id||b.customer_id||b.id));
  const title=method.code==='video'?'視訊諮詢服務':'文字諮詢服務';
  rows.push({bookingId:b.id,bookingNo:b.booking_no,date:stamp,method:method.code,cells:[b.booking_no,'B2C','會員載具',carrier,carrier,'','',customer.full_name.trim(),String(customer.full_address||''),phone,email||'',title,'應稅',1,'次',amount,amount,'','']});
 }
 rows.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)||a.bookingNo.localeCompare(b.bookingNo));
 return {rows,issues,alreadyExported,excluded,missingEmail,legacyDates,count:rows.length,total:Math.round(rows.reduce((sum,row)=>sum+Number(row.cells[16]),0)*100)/100};
}
