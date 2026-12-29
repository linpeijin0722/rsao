import {profileEmail} from './profile-email';
// Amego's supported member carriers: https://invoice.amego.tw/info_detail?mid=73
// This integration uses only customer email or a + a Taiwan mobile number.
export function invoiceContact(emailValue:unknown,phoneValue:unknown){
 const email=profileEmail(emailValue),phone=String(phoneValue||'').trim();
 const mobile=phone.replace(/[\s()（）\-－]/g,'').replace(/^(?:\+886|00886|886)0?/,'0');
 return {email,phone,carrier:email||(/^09\d{8}$/.test(mobile)?'a'+mobile:null)};
}
export function validInvoiceCarrier(value:unknown){
 if(typeof value!=='string'||!value)return false;
 if(/^a09[0-9]{8}$/.test(value))return true;
 try{return !!profileEmail(value)&&value===profileEmail(value)}catch{return false}
}
export function invoiceAddress(value:unknown){
 const address=String(value||'').trim();
 // Address is optional. Do not silently truncate a user's real address.
 return {address:address.length>100?'':address,omitted:address.length>100};
}
export function compatibleInvoiceRows<T extends {bookingId:string;bookingNo:string;cells:(string|number)[]}>(input:T[]){
 const rows:T[]=[],issues:{bookingId:string;bookingNo:string;reason:string}[]=[];let addressOmitted=0;
 for(const original of input){
  const row={...original,cells:[...original.cells]};
  try{
   if(row.cells.length!==19)throw Error('發票欄位格式錯誤');
   const contact=invoiceContact(row.cells[10],row.cells[9]);
   if(!validInvoiceCarrier(row.cells[3])||row.cells[3]!==row.cells[4]){
    if(!contact.carrier)throw Error('請補上有效信箱或台灣手機，才能建立會員載具');
    row.cells[3]=contact.carrier;row.cells[4]=contact.carrier;
   }
   const address=invoiceAddress(row.cells[8]);row.cells[8]=address.address;if(address.omitted)addressOmitted++;
   rows.push(row);
  }catch(error){issues.push({bookingId:row.bookingId,bookingNo:row.bookingNo,reason:error instanceof Error?error.message:'發票資料需要核對'})}
 }
 return {rows,issues,addressOmitted};
}
