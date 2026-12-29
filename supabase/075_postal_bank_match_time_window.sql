-- 已安裝073者執行本檔。僅更新配對規則，不重設設定、不立即收信或核帳。
begin;
do $$ begin
 if to_regprocedure('public.bank_mail_reconcile(uuid)') is null then raise exception '請先執行073_yahoo_bank_reconciliation.sql';end if;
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
revoke all on function public.bank_mail_reconcile(uuid) from public,anon,authenticated;
grant execute on function public.bank_mail_reconcile(uuid) to service_role;
commit;
