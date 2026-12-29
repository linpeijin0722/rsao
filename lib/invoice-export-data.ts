import {adminSupabase} from './supabase';
import {invoiceRange,prepareInvoiceRows,type InvoiceFilters} from './invoice-export';
export async function invoiceData(filters:InvoiceFilters){
 const db=adminSupabase(),rows:any[]=[],{start,end}=invoiceRange(filters);
 const columns=filters.dateBasis==='created'?['created_at']:['transfer_reported_at','paid_at','created_at'];
 for(const column of columns)for(let offset=0;;offset+=500){
  let query=db.from('bookings').select('id,customer_id,booking_no,status,payment_status,total_price,created_at,paid_at,transfer_reported_at,customers(id,full_name,email,phone,full_address,line_user_id,line_display_name),consultation_methods!inner(code)').eq('payment_status','paid').in('consultation_methods.code',filters.methods).gte(column,start).lt(column,end).order('id').range(offset,offset+499);
  if(filters.dateBasis==='payment'&&column!=='transfer_reported_at')query=query.is('transfer_reported_at',null);
  if(filters.dateBasis==='payment'&&column==='created_at')query=query.is('paid_at',null);
  const {data,error}=await query;if(error)throw Error('訂單查詢失敗，請確認071信箱資料庫更新已完成。');rows.push(...data||[]);
  if(rows.length>10000)throw Error('訂單超過10000筆，請縮小日期範圍分批匯出。');if((data||[]).length<500)break;
 }
 const exported=new Set<string>(),ids=[...new Set(rows.map(row=>row.id))];
 for(let offset=0;offset<ids.length;offset+=200)for(let page=0;;page+=500){const {data,error}=await db.from('invoice_export_items').select('booking_id').in('booking_id',ids.slice(offset,offset+200)).order('booking_id').order('batch_id').range(page,page+499);if(error)throw Error('請先執行072電子發票匯出資料庫更新。');for(const row of data||[])exported.add(row.booking_id);if((data||[]).length<500)break}
 // Even an empty selection must report a missing migration rather than look successfully configured.
 if(!ids.length){const {error}=await db.from('invoice_export_batches').select('id').limit(1);if(error)throw Error('請先執行072電子發票匯出資料庫更新。')}
 return prepareInvoiceRows(rows,filters,exported);
}
