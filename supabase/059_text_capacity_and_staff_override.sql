begin;

-- A service-only RPC sets this flag. Customer JSON cannot authorize a bypass.
alter table public.bookings add column if not exists staff_created boolean not null default false;

create or replace function public.text_capacity_status(p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 s public.text_capacity_settings%rowtype;
 local_now timestamp:=p_at at time zone 'Asia/Taipei';
 month_start date:=date_trunc('month',local_now)::date;
 days_in_month integer;
 used_count integer:=0;
 allowed_count integer:=0;
 unlimited boolean:=false;
 next_release timestamptz;
begin
 select * into s from public.text_capacity_settings where id=true;
 if not found then return jsonb_build_object('available',false,'reason','missing_settings','used',0,'released',0,'remaining',0);end if;
 select count(*) into used_count from public.bookings b
 join public.consultation_methods m on m.id=b.consultation_method_id
 where m.code='text' and not b.staff_created
 and b.status not in ('cancelled','canceled','expired','refunded')
 and b.payment_status not in ('failed','refunded')
 and not (b.payment_status='pending' and b.expires_at is not null and b.expires_at<=p_at)
 and b.created_at>=month_start::timestamp at time zone 'Asia/Taipei'
 and b.created_at<(month_start+interval '1 month') at time zone 'Asia/Taipei';
 days_in_month:=extract(day from month_start+interval '1 month - 1 day');
 if s.mode='monthly' then
  unlimited:=s.monthly_limit is null and not exists(select 1 from public.text_capacity_date_overrides where release_date between month_start and local_now::date);
  select coalesce(sum(coalesce(o.release_count,case when s.monthly_limit is null then 0 else
   ceil(s.monthly_limit*extract(day from d)::numeric/days_in_month)-ceil(s.monthly_limit*(extract(day from d)::integer-1)::numeric/days_in_month) end)),0)::integer into allowed_count
  from generate_series(month_start,local_now::date,interval '1 day') d
  left join public.text_capacity_date_overrides o on o.release_date=d::date
  where d::date<local_now::date or local_now::time>=s.release_time;
 else
  select coalesce(sum(coalesce(o.release_count,r.release_count)),0)::integer into allowed_count
  from generate_series(month_start,local_now::date,interval '1 day') d
  left join public.text_capacity_date_overrides o on o.release_date=d::date
  left join public.text_weekly_release_rules r on r.weekday=extract(isodow from d)::integer and r.enabled
  where (d::date<local_now::date or local_now::time>=s.release_time);
 end if;
 select min((d::date+s.release_time) at time zone 'Asia/Taipei') into next_release
 from generate_series(local_now::date,local_now::date+interval '32 days',interval '1 day') d
 left join public.text_capacity_date_overrides o on o.release_date=d::date
 left join public.text_weekly_release_rules r on r.weekday=extract(isodow from d)::integer and r.enabled
 where (d::date+s.release_time) at time zone 'Asia/Taipei'>p_at
 and coalesce(o.release_count,case when s.mode='weekly' then coalesce(r.release_count,0) when s.monthly_limit is null then 0 else
  ceil(s.monthly_limit*extract(day from d)::numeric/extract(day from date_trunc('month',d)+interval '1 month - 1 day'))-
  ceil(s.monthly_limit*(extract(day from d)::integer-1)::numeric/extract(day from date_trunc('month',d)+interval '1 month - 1 day')) end)>0;
 return jsonb_build_object('available',s.enabled and (unlimited or used_count<allowed_count),
 'reason',case when not s.enabled then 'disabled' when unlimited or used_count<allowed_count then 'available' when allowed_count=0 then 'not_released' else 'full' end,
 'used',used_count,'released',case when unlimited then null else allowed_count end,
 'remaining',case when unlimited then null else greatest(0,allowed_count-used_count) end,
 'unlimited',unlimited,'nextReleaseAt',case when s.enabled then next_release else null end,'mode',s.mode,'releaseTime',s.release_time);
end $$;
revoke all on function public.text_capacity_status(timestamptz) from public,anon,authenticated;
grant execute on function public.text_capacity_status(timestamptz) to service_role;

create or replace function public.text_booking_available() returns boolean
language sql security definer set search_path=public as $$
 select coalesce((public.text_capacity_status(now())->>'available')::boolean,false);
$$;

create or replace function public.enforce_text_capacity() returns trigger
language plpgsql security definer set search_path=public as $$
declare method_code text;
begin
 if new.staff_created then
  if current_setting('app.staff_booking_insert',true) is distinct from 'authorized' then
   raise exception '手動預約只能由後台建立';
  end if;
  return new;
 end if;
 select code into method_code from public.consultation_methods where id=new.consultation_method_id;
 if method_code='text' then
  perform pg_advisory_xact_lock(hashtext('lin-a-sao-text-capacity'));
  if not public.text_booking_available() then raise exception '文字諮詢目前已額滿';end if;
 end if;
 return new;
end $$;
drop trigger if exists enforce_text_capacity_trigger on public.bookings;
create trigger enforce_text_capacity_trigger before insert on public.bookings for each row execute function public.enforce_text_capacity();

create or replace function public.create_staff_manual_booking(p_booking jsonb)
returns table(id uuid,booking_no text) language plpgsql set search_path=public as $$
declare previous_flag text:=current_setting('app.staff_booking_insert',true);
begin
 perform set_config('app.staff_booking_insert','authorized',true);
 return query insert into public.bookings as b(booking_no,customer_id,consultation_method_id,slot_start,slot_end,subtotal,total_price,payment_method,payment_status,status,expires_at,staff_created)
 values(p_booking->>'booking_no',(p_booking->>'customer_id')::uuid,(p_booking->>'consultation_method_id')::uuid,
 (p_booking->>'slot_start')::timestamptz,(p_booking->>'slot_end')::timestamptz,(p_booking->>'subtotal')::integer,(p_booking->>'total_price')::integer,
 p_booking->>'payment_method','pending','pending_payment',(p_booking->>'expires_at')::timestamptz,true)
 returning b.id,b.booking_no;
 perform set_config('app.staff_booking_insert',coalesce(previous_flag,''),true);
end $$;
revoke all on function public.create_staff_manual_booking(jsonb) from public,anon,authenticated;
grant execute on function public.create_staff_manual_booking(jsonb) to service_role;
grant execute on function public.text_booking_available() to anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
