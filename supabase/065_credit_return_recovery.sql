begin;
-- Gateway confirmation is separate from staff reconciliation; no full card data is stored.
create table if not exists public.credit_payment_reviews(
 booking_id uuid primary key references public.bookings(id),
 trade_no text not null unique,
 confirmed_at timestamptz not null default now(),
 notice_state text not null default 'pending' check(notice_state in ('pending','sending','sent')),
 notice_claimed_at timestamptz,
 notice_sent_at timestamptz
);
alter table public.credit_payment_reviews enable row level security;
revoke all on public.credit_payment_reviews from public,anon,authenticated;
grant all on public.credit_payment_reviews to service_role;
create or replace function public.record_credit_payment_review(p_booking_no text,p_trade_no text,p_amount numeric,p_type text)
returns boolean language plpgsql security definer set search_path=public as $$
declare b public.bookings%rowtype; existing_trade text; late boolean; keep_report boolean;
begin
 select * into b from public.bookings where booking_no=p_booking_no for update;
 if not found then raise exception '找不到付款訂單';end if;
 if p_amount is null or p_amount<>b.total_price or nullif(trim(p_trade_no),'') is null then raise exception '刷卡交易資料與訂單不符';end if;
 if p_type is null or upper(p_type) not like '%CREDIT%' then raise exception '不是信用卡交易';end if;
 if b.payment_status='paid' then return false;end if;
 late:=b.status='expired' or (b.status in ('cancelled','canceled') and b.cancellation_reason='超過繳費期限') or (b.expires_at is not null and b.expires_at<=now());
 if not ((b.status in ('pending_payment','confirmed') and b.payment_status='pending') or
   (b.payment_status in ('pending','failed') and (b.status='expired' or (b.status in ('cancelled','canceled') and b.cancellation_reason='超過繳費期限'))))
 then raise exception '此訂單已取消或退款，刷卡款項需要人工處理';end if;
 select trade_no into existing_trade from public.credit_payment_reviews where booking_id=b.id;
 if existing_trade is not null then
  if existing_trade<>p_trade_no then raise exception '此訂單已有不同刷卡交易，請人工核對';end if;
  return true;
 end if;
 keep_report:=b.payment_provider_type='CREDIT_REPORTED' and b.transfer_reported_at is not null and b.transfer_account_last5 ~ '^[0-9]{4}$';
 insert into public.credit_payment_reviews(booking_id,trade_no) values(b.id,p_trade_no);
 update public.bookings set payment_method='credit_card',payment_provider='newebpay',payment_provider_type=p_type,
 payment_provider_trade_no=p_trade_no,collection_source='newebpay',transfer_status='reported',
 transfer_account_last5=case when keep_report then b.transfer_account_last5 else null end,
 transfer_reported_at=case when keep_report then b.transfer_reported_at else null end,
 transfer_amount=case when keep_report then b.transfer_amount else null end,transfer_time=null,
 expires_at=case when late then b.expires_at else null end,updated_at=now() where id=b.id;
 return true;
end $$;
create or replace function public.claim_credit_review_notice(p_booking_no text)
returns boolean language plpgsql security definer set search_path=public as $$
declare claimed uuid;
begin
 update public.credit_payment_reviews r set notice_state='sending',notice_claimed_at=now()
 from public.bookings b where b.id=r.booking_id and b.booking_no=p_booking_no and b.payment_status in ('pending','failed')
 and (b.status in ('pending_payment','confirmed','expired') or (b.status in ('cancelled','canceled') and b.cancellation_reason='超過繳費期限'))
 and (r.notice_state='pending' or (r.notice_state='sending' and r.notice_claimed_at<now()-interval '5 minutes'))
 returning r.booking_id into claimed;
 return claimed is not null;
end $$;
revoke all on function public.record_credit_payment_review(text,text,numeric,text),public.claim_credit_review_notice(text) from public,anon,authenticated;
grant execute on function public.record_credit_payment_review(text,text,numeric,text),public.claim_credit_review_notice(text) to service_role;
notify pgrst,'reload schema';
commit;
