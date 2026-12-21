begin;
do $$begin
 if to_regprocedure('public.sync_text_capacity_batches(timestamp with time zone)') is null then raise exception '請先完成060每週名額批次更新，再執行063';end if;
end $$;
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
declare b public.bookings%rowtype; existing_trade text;
begin
 select * into b from public.bookings where booking_no=p_booking_no for update;
 if not found then raise exception '找不到付款訂單';end if;
 if p_amount is null or p_amount<>b.total_price or nullif(trim(p_trade_no),'') is null then raise exception '刷卡交易資料與訂單不符';end if;
 if upper(p_type) not like '%CREDIT%' then raise exception '不是信用卡交易';end if;
 if b.payment_status='paid' then return false;end if;
 if b.status not in ('pending_payment','confirmed') or b.payment_status in ('refunded','failed') then raise exception '訂單已失效或取消，刷卡款項需要人工處理';end if;
 select trade_no into existing_trade from public.credit_payment_reviews where booking_id=b.id;
 if existing_trade is not null then
  if existing_trade<>p_trade_no then raise exception '此訂單已有不同刷卡交易，請人工核對';end if;
  return true;
 end if;
 insert into public.credit_payment_reviews(booking_id,trade_no) values(b.id,p_trade_no);
 update public.bookings set payment_method='credit_card',payment_provider='newebpay',payment_provider_type=p_type,
 payment_provider_trade_no=p_trade_no,collection_source='newebpay',transfer_status='reported',transfer_account_last5=null,
 transfer_reported_at=null,transfer_amount=null,transfer_time=null,expires_at=null,updated_at=now()
 where id=b.id;
 return true;
end $$;
create or replace function public.claim_credit_review_notice(p_booking_no text)
returns boolean language plpgsql security definer set search_path=public as $$
declare claimed uuid;
begin
 update public.credit_payment_reviews r set notice_state='sending',notice_claimed_at=now()
 from public.bookings b where b.id=r.booking_id and b.booking_no=p_booking_no and b.payment_status='pending'
 and b.status in ('pending_payment','confirmed') and (r.notice_state='pending' or (r.notice_state='sending' and r.notice_claimed_at<now()-interval '5 minutes'))
 returning r.booking_id into claimed;
 return claimed is not null;
end $$;
revoke all on function public.record_credit_payment_review(text,text,numeric,text),public.claim_credit_review_notice(text) from public,anon,authenticated;
grant execute on function public.record_credit_payment_review(text,text,numeric,text),public.claim_credit_review_notice(text) to service_role;

-- Each batch lives through the end of the next Taipei calendar day.
create or replace function public.text_capacity_status(p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public as $$
declare s public.text_capacity_settings%rowtype;remaining_count integer:=0;used_count integer:=0;released_count integer:=0;
 selected_batch uuid;selected_release timestamptz;next_release timestamptz;
begin
 perform public.sync_text_capacity_batches(p_at);
 select * into s from public.text_capacity_settings where id=true;
 if not found then return jsonb_build_object('available',false,'reason','missing_settings','remaining',0,'released',0,'used',0);end if;
 with eligible as (
  select b.id,b.release_at,b.capacity,count(x.id)::integer as used from public.text_capacity_batches b
  left join public.bookings x on x.text_capacity_batch_id=b.id and not x.staff_created
   and x.status not in ('cancelled','canceled','expired','refunded') and x.payment_status not in ('failed','refunded')
   and not(x.payment_status='pending' and x.expires_at is not null and x.expires_at<=p_at)
  where b.release_at<=p_at and (b.release_at at time zone 'Asia/Taipei')::date>=(p_at at time zone 'Asia/Taipei')::date-1
  group by b.id,b.release_at,b.capacity
 )
 select coalesce(sum(greatest(0,capacity-used)),0)::integer,coalesce(sum(used),0)::integer,coalesce(sum(capacity),0)::integer,
 (array_agg(id order by release_at) filter(where used<capacity))[1],(array_agg(release_at order by release_at) filter(where used<capacity))[1]
 into remaining_count,used_count,released_count,selected_batch,selected_release from eligible;
 select min((d::date+s.release_time) at time zone 'Asia/Taipei') into next_release
 from generate_series((p_at at time zone 'Asia/Taipei')::date,(p_at at time zone 'Asia/Taipei')::date+interval '8 days',interval '1 day') d
 join public.text_weekly_release_rules r on r.weekday=extract(isodow from d)::integer and r.enabled and r.release_count>0
 where (d::date+s.release_time) at time zone 'Asia/Taipei'>p_at
 and not exists(select 1 from public.text_capacity_batches old where (old.release_at at time zone 'Asia/Taipei')::date=d::date);
 return jsonb_build_object('available',s.enabled and remaining_count>0,'reason',case when not s.enabled then 'disabled' when released_count=0 then 'not_released' when remaining_count=0 then 'full' else 'available' end,
 'used',used_count,'released',released_count,'remaining',case when s.enabled then remaining_count else 0 end,'unlimited',false,
 'batchId',selected_batch,'batchReleasedAt',selected_release,'nextReleaseAt',case when s.enabled then next_release else null end,'mode','weekly','releaseTime',s.release_time);
end $$;
-- The existing insertion trigger uses batchId from this function under the same advisory transaction lock: oldest available first.
revoke all on function public.text_capacity_status(timestamptz) from public,anon,authenticated;
grant execute on function public.text_capacity_status(timestamptz) to service_role;
notify pgrst,'reload schema';
commit;
