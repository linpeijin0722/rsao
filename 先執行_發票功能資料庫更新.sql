-- 林阿嫂rsao專案使用，不是子龍廟。貼上本檔全部內容至Supabase SQL Editor執行。
-- 已執行071也可重跑；不會清除既有信箱或匯出紀錄。

begin;
alter table public.customers add column if not exists email text;
alter table public.customers drop constraint if exists customers_email_length;
alter table public.customers add constraint customers_email_length check(email is null or char_length(email)<=254);
notify pgrst,'reload schema';
commit;

begin;
create table if not exists public.invoice_export_batches(
 id uuid primary key default gen_random_uuid(),created_at timestamptz not null default now(),
 filters jsonb not null,rows jsonb not null check(jsonb_typeof(rows)='array'),
 row_count integer not null check(row_count>0),total numeric(16,2) not null check(total>0)
);
create table if not exists public.invoice_export_items(
 batch_id uuid not null references public.invoice_export_batches(id),booking_id uuid not null references public.bookings(id),
 primary key(batch_id,booking_id)
);
create index if not exists invoice_export_items_booking_idx on public.invoice_export_items(booking_id);
alter table public.invoice_export_batches enable row level security;
alter table public.invoice_export_items enable row level security;
revoke all on public.invoice_export_batches,public.invoice_export_items from public,anon,authenticated;
grant select on public.invoice_export_batches,public.invoice_export_items to service_role;
create or replace function public.create_invoice_export_batch(p_filters jsonb,p_rows jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare batch uuid;item jsonb;b public.bookings%rowtype;amount numeric;sum_amount numeric:=0;include_old boolean;
begin
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception '匯出資料格式錯誤';end if;
 if jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>10000 then raise exception '一次可匯出1至10000筆訂單';end if;
 if (select count(distinct r->>'bookingId') from jsonb_array_elements(p_rows) r)<>jsonb_array_length(p_rows) then raise exception '匯出包含重複訂單';end if;
 include_old:=coalesce((p_filters->>'includeExported')::boolean,false);
 perform pg_advisory_xact_lock(hashtext('rsao-invoice-export'));
 for item in select value from jsonb_array_elements(p_rows) order by value->>'bookingId' loop
  select * into b from public.bookings where id=(item->>'bookingId')::uuid for update;
  if not found or b.payment_status is distinct from 'paid' or b.status in ('cancelled','canceled','expired','refunded') then raise exception '訂單付款狀態已變更，請重新查詢';end if;
  if jsonb_typeof(item->'cells') is distinct from 'array' or jsonb_array_length(item->'cells')<>19 then raise exception '發票欄位格式錯誤';end if;
  amount:=(item->'cells'->>15)::numeric;
  if b.booking_no is distinct from item->>'bookingNo' or b.booking_no is distinct from item->'cells'->>0 or amount is distinct from b.total_price or amount<=0 or (item->'cells'->>16)::numeric is distinct from amount then raise exception '訂單金額已變更，請重新查詢';end if;
  if not include_old and exists(select 1 from public.invoice_export_items where booking_id=b.id) then raise exception '部分訂單已由其他工作人員匯出，請重新查詢';end if;
  sum_amount:=sum_amount+amount;
 end loop;
 insert into public.invoice_export_batches(filters,rows,row_count,total) values(p_filters,p_rows,jsonb_array_length(p_rows),sum_amount) returning id into batch;
 insert into public.invoice_export_items(batch_id,booking_id) select batch,(r->>'bookingId')::uuid from jsonb_array_elements(p_rows) r;
 return batch;
end $$;
revoke all on function public.create_invoice_export_batch(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.create_invoice_export_batch(jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
