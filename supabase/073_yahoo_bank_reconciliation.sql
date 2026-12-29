-- 林阿嫂預約系統：Yahoo郵局入帳核對。預設關閉、自動核帳預設不啟用。
begin;
create table if not exists public.bank_mail_settings(
 id boolean primary key default true check(id),enabled boolean not null default false,
 mode text not null default 'review' check(mode in ('review','auto')),
 poll_minutes integer not null default 5 check(poll_minutes in (5,10,30)),revision integer not null default 1
);
insert into public.bank_mail_settings(id) values(true) on conflict do nothing;
create table if not exists public.bank_mail_state(
 id boolean primary key default true check(id),mailbox_key text,uid_validity text,last_uid bigint not null default 0,
 lock_token uuid,locked_until timestamptz,last_started_at timestamptz,last_finished_at timestamptz,
 last_error text,last_read_count integer not null default 0,last_confirmed_count integer not null default 0
);
insert into public.bank_mail_state(id) values(true) on conflict do nothing;
create table if not exists public.bank_mail_receipts(
 id uuid primary key default gen_random_uuid(),source_key text not null unique,source_digest text,
 imported_at timestamptz not null default now(),last_checked_at timestamptz,sender text,subject text,message_id text,notice_no text,
 verified boolean not null default false,parse_ok boolean not null default false,reason text,
 receiver_account text,receiver_masked text,sender_masked text,sender_last5 text,amount numeric,
 bank_received_at timestamptz,sender_bank text,event_key text,
 state text not null default 'unmatched' check(state in ('invalid','unverified','unmatched','matched','ambiguous','late','confirmed','duplicate')),
 booking_id uuid references public.bookings(id),candidate_booking_nos text[] not null default '{}',
 duplicate_of uuid references public.bank_mail_receipts(id),effects_pending boolean not null default false,
 effect_attempts integer not null default 0,last_effect_error text
);
create index if not exists bank_mail_event_idx on public.bank_mail_receipts(event_key);
create index if not exists bank_mail_pending_check_idx on public.bank_mail_receipts(last_checked_at nulls first) where state in ('unmatched','matched','late');
create index if not exists bookings_bank_mail_match_idx on public.bookings(transfer_account_last5,transfer_amount) where payment_status='pending' and payment_method='transfer' and transfer_status='reported';
create index if not exists bank_mail_notice_idx on public.bank_mail_receipts(notice_no,message_id);
create unique index if not exists bank_mail_confirmed_booking_idx on public.bank_mail_receipts(booking_id) where state='confirmed';
alter table public.bookings add column if not exists bank_mail_receipt_id uuid references public.bank_mail_receipts(id);
alter table public.bookings add column if not exists bank_received_at timestamptz;
create unique index if not exists bookings_bank_mail_receipt_idx on public.bookings(bank_mail_receipt_id) where bank_mail_receipt_id is not null;
alter table public.bank_mail_settings enable row level security;
alter table public.bank_mail_state enable row level security;
alter table public.bank_mail_receipts enable row level security;
revoke all on public.bank_mail_settings,public.bank_mail_state,public.bank_mail_receipts from public,anon,authenticated;
grant select,update on public.bank_mail_settings,public.bank_mail_state,public.bank_mail_receipts to service_role;

create or replace function public.bank_mail_claim(p_force boolean,p_mailbox_key text)
returns jsonb language plpgsql security definer set search_path=public,pg_catalog as $$
declare s bank_mail_state;cfg bank_mail_settings;t uuid:=gen_random_uuid();
begin
 select * into s from bank_mail_state where id for update;
 select * into cfg from bank_mail_settings where id;
 if s.locked_until>now() then return null; end if;
 if not p_force and (not cfg.enabled or s.last_started_at>now()-make_interval(mins=>cfg.poll_minutes)) then return null; end if;
 if s.mailbox_key is distinct from p_mailbox_key then s.last_uid:=0;s.uid_validity:=null;end if;
 update bank_mail_state set mailbox_key=p_mailbox_key,last_uid=s.last_uid,uid_validity=s.uid_validity,
 lock_token=t,locked_until=now()+interval '3 minutes',last_started_at=now() where id;
 return jsonb_build_object('token',t,'last_uid',s.last_uid,'uid_validity',s.uid_validity);
end $$;

create or replace function public.bank_mail_record(p jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
declare r bank_mail_receipts;other bank_mail_receipts;new_id uuid;
begin
 perform pg_advisory_xact_lock(73001);
 select * into r from bank_mail_receipts where source_key=p->>'source_key';
 if found then return r.id;end if;
 insert into bank_mail_receipts(source_key,source_digest,sender,subject,message_id,notice_no,verified,parse_ok,reason,receiver_account,receiver_masked,sender_masked,sender_last5,amount,bank_received_at,sender_bank,event_key,state)
 values(p->>'source_key',p->>'source_digest',p->>'sender',p->>'subject',p->>'message_id',p->>'notice_no',coalesce((p->>'verified')::boolean,false),coalesce((p->>'parse_ok')::boolean,false),p->>'reason',p->>'receiver_account',p->>'receiver_masked',p->>'sender_masked',p->>'sender_last5',(p->>'amount')::numeric,(p->>'bank_received_at')::timestamptz,p->>'sender_bank',p->>'event_key',case when not coalesce((p->>'parse_ok')::boolean,false) then 'invalid' when not coalesce((p->>'verified')::boolean,false) then 'unverified' else 'unmatched' end) returning * into r;
 if r.verified then
  select * into other from bank_mail_receipts where id<>r.id and verified and state<>'duplicate' and (notice_no=r.notice_no or message_id=r.message_id) order by imported_at limit 1;
  if found and other.event_key=r.event_key then
   update bank_mail_receipts set state='duplicate',duplicate_of=other.id,reason='相同郵局通知，已略過' where id=r.id;
  elsif found then
   update bank_mail_receipts set state='ambiguous',reason='相同通知編號內容不同，需人工核對' where id in (r.id,other.id) and state<>'confirmed';
  elsif exists(select 1 from bank_mail_receipts where id<>r.id and verified and event_key=r.event_key and state<>'duplicate') then
   update bank_mail_receipts set state='ambiguous',reason='同分鐘有相同金額及帳號的不同通知，需人工核對' where verified and event_key=r.event_key and state not in ('confirmed','duplicate');
  end if;
 end if;
 return r.id;
end $$;

create or replace function public.bank_mail_reconcile(p_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_catalog as $$
declare r bank_mail_receipts;cfg bank_mail_settings;b bookings;ids uuid[];numbers text[];
begin
 perform pg_advisory_xact_lock(73001);
 select * into r from bank_mail_receipts where id=p_id for update;
 if not found or not r.verified or not r.parse_ok or r.state in ('confirmed','duplicate','ambiguous') then return jsonb_build_object('confirmed',false);end if;
 select * into cfg from bank_mail_settings where id for share;
 update bank_mail_receipts set last_checked_at=now() where id=r.id;
 if exists(select 1 from bank_mail_receipts where id<>r.id and verified and event_key=r.event_key and state<>'duplicate') then
  update bank_mail_receipts set state='ambiguous',reason='同分鐘有多筆相同入帳資料，需人工核對' where id=r.id;
  return jsonb_build_object('confirmed',false);
 end if;
 -- 不以匯款人姓名判定；必須同時符合末五碼、金額、匯款日期、收款帳戶及待核帳狀態。
 select array_agg(x.id),array_agg(x.booking_no) into ids,numbers from bookings x where
 x.payment_status='pending' and x.payment_method='transfer' and x.transfer_status='reported'
 and x.transfer_account_last5=r.sender_last5 and x.transfer_amount=r.amount and x.total_price=r.amount
 and x.bank_account_snapshot->>'bank_code'='700'
 and regexp_replace(coalesce(x.bank_account_snapshot->>'account_number',''),'[^0-9]','','g')=r.receiver_account
 and (x.transfer_time at time zone 'Asia/Taipei')::date=(r.bank_received_at at time zone 'Asia/Taipei')::date
 and r.bank_received_at>=x.created_at-interval '2 minutes'
 and r.bank_received_at>=x.transfer_reported_at-interval '60 minutes'
 and r.bank_received_at<=x.transfer_reported_at+interval '5 minutes'
 and x.status in ('pending_payment','confirmed') and (x.expires_at is null or x.expires_at>now());
 if coalesce(cardinality(ids),0)=0 then
  update bank_mail_receipts set state=case when exists(select 1 from bookings x where x.payment_method='transfer' and x.transfer_account_last5=r.sender_last5 and x.total_price=r.amount and x.payment_status<>'paid' and (x.status not in ('pending_payment','confirmed') or x.expires_at<=now()) and x.bank_account_snapshot->>'bank_code'='700' and regexp_replace(coalesce(x.bank_account_snapshot->>'account_number',''),'[^0-9]','','g')=r.receiver_account) then 'late' else 'unmatched' end,
   reason='尚無唯一有效的轉帳回報可核對',booking_id=null,candidate_booking_nos='{}' where id=r.id;
 elsif cardinality(ids)>1 then
  update bank_mail_receipts set state='ambiguous',reason='符合多張訂單，需人工核對',candidate_booking_nos=numbers,booking_id=null where id=r.id;
 else
  select * into b from bookings where id=ids[1] for update;
  if b.payment_status<>'pending' or b.status not in ('pending_payment','confirmed') or b.expires_at<=now()
   or b.payment_method<>'transfer' or b.transfer_status<>'reported' or b.transfer_account_last5 is distinct from r.sender_last5
   or b.transfer_amount is distinct from r.amount or b.total_price is distinct from r.amount
   or b.bank_account_snapshot->>'bank_code' is distinct from '700'
   or regexp_replace(coalesce(b.bank_account_snapshot->>'account_number',''),'[^0-9]','','g')<>r.receiver_account
   or (b.transfer_time at time zone 'Asia/Taipei')::date is distinct from (r.bank_received_at at time zone 'Asia/Taipei')::date
   or r.bank_received_at<b.created_at-interval '2 minutes' or b.transfer_reported_at is null
   or r.bank_received_at<b.transfer_reported_at-interval '60 minutes' or r.bank_received_at>b.transfer_reported_at+interval '5 minutes'
  then return jsonb_build_object('confirmed',false);end if;
  update bank_mail_receipts set state='matched',reason='符合唯一訂單；等待啟用自動核帳或人工核帳',booking_id=b.id,candidate_booking_nos=numbers where id=r.id;
  if cfg.enabled and cfg.mode='auto' then
   update bookings set payment_status='paid',status='confirmed',transfer_status='confirmed',paid_at=now(),updated_at=now(),
    bank_received_at=r.bank_received_at,bank_mail_receipt_id=r.id,collection_source='bank_email',payment_provider='post_bank_email',payment_provider_type='postal_deposit_notice',
    payment_notification_status='pending',payment_notification_error=null,payment_notification_next_retry_at=now(),payment_notified_at=null where id=b.id;
   update bank_mail_receipts set state='confirmed',reason='郵局入帳已核對，自動核帳完成',effects_pending=true where id=r.id;
   return jsonb_build_object('confirmed',true,'booking_no',b.booking_no);
  end if;
 end if;
 return jsonb_build_object('confirmed',false);
end $$;
revoke all on function public.bank_mail_claim(boolean,text),public.bank_mail_record(jsonb),public.bank_mail_reconcile(uuid) from public,anon,authenticated;
grant execute on function public.bank_mail_claim(boolean,text),public.bank_mail_record(jsonb),public.bank_mail_reconcile(uuid) to service_role;
commit;
