begin;
alter table public.text_capacity_batches add column if not exists is_daily_override boolean not null default false;
drop index if exists public.text_capacity_batches_one_per_day;
create unique index text_capacity_batches_one_per_day on public.text_capacity_batches (((release_at at time zone 'Asia/Taipei')::date)) where not is_daily_override;
create table if not exists public.text_capacity_today_overrides(
 override_date date primary key,capacity integer not null check(capacity>=0),batch_id uuid not null references public.text_capacity_batches(id),enabled boolean not null default true,updated_at timestamptz not null default now()
);
alter table public.text_capacity_today_overrides enable row level security;
revoke all on public.text_capacity_today_overrides from public,anon,authenticated;
grant select on public.text_capacity_today_overrides to service_role;
create or replace function public.text_capacity_weekly_status(p_at timestamptz default now())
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
  where not b.is_daily_override and b.release_at<=p_at and (b.release_at at time zone 'Asia/Taipei')::date>=(p_at at time zone 'Asia/Taipei')::date-1
  group by b.id,b.release_at,b.capacity
 )
 select coalesce(sum(greatest(0,capacity-used)),0)::integer,coalesce(sum(used),0)::integer,coalesce(sum(capacity),0)::integer,
 (array_agg(id order by release_at) filter(where used<capacity))[1],(array_agg(release_at order by release_at) filter(where used<capacity))[1]
 into remaining_count,used_count,released_count,selected_batch,selected_release from eligible;
 select min((d::date+s.release_time) at time zone 'Asia/Taipei') into next_release
 from generate_series((p_at at time zone 'Asia/Taipei')::date,(p_at at time zone 'Asia/Taipei')::date+interval '8 days',interval '1 day') d
 join public.text_weekly_release_rules r on r.weekday=extract(isodow from d)::integer and r.enabled and r.release_count>0
 where (d::date+s.release_time) at time zone 'Asia/Taipei'>p_at
 and not exists(select 1 from public.text_capacity_batches old where not old.is_daily_override and (old.release_at at time zone 'Asia/Taipei')::date=d::date);
 return jsonb_build_object('available',s.enabled and remaining_count>0,'reason',case when not s.enabled then 'disabled' when released_count=0 then 'not_released' when remaining_count=0 then 'full' else 'available' end,
 'used',used_count,'released',released_count,'remaining',case when s.enabled then remaining_count else 0 end,'unlimited',false,
 'batchId',selected_batch,'batchReleasedAt',selected_release,'nextReleaseAt',case when s.enabled then next_release else null end,'mode','weekly','releaseTime',s.release_time);
end $$;

create or replace function public.text_capacity_status(p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public as $$
declare normal jsonb;o public.text_capacity_today_overrides%rowtype;used_count integer;enabled_now boolean;local_date date:=(p_at at time zone 'Asia/Taipei')::date;override_used integer;
begin
 normal:=public.text_capacity_weekly_status(p_at);
 select * into o from public.text_capacity_today_overrides where override_date=local_date;
 if found and o.enabled then
  select count(*)::integer into used_count from public.bookings x join public.consultation_methods m on m.id=x.consultation_method_id
  where m.code='text' and not x.staff_created and (x.created_at at time zone 'Asia/Taipei')::date=local_date and x.created_at<=p_at
  and x.status not in ('cancelled','canceled','expired','refunded') and x.payment_status not in ('failed','refunded')
  and not(x.payment_status='pending' and x.expires_at is not null and x.expires_at<=p_at);
  select enabled into enabled_now from public.text_capacity_settings where id=true;
  return normal||jsonb_build_object('available',enabled_now and used_count<o.capacity,'reason',case when not enabled_now then 'disabled' when used_count>=o.capacity then 'full' else 'available' end,
   'remaining',case when enabled_now then greatest(0,o.capacity-used_count) else 0 end,'released',o.capacity,'used',used_count,'batchId',o.batch_id,'batchReleasedAt',o.updated_at,'mode','today','nextReleaseAt',null);
 end if;
 -- 撤銷當日設定後，當日已使用的臨時名額仍占用原規則名額，避免重複開放。
 select count(*)::integer into override_used from public.bookings x join public.text_capacity_batches b on b.id=x.text_capacity_batch_id
 where b.is_daily_override and (x.created_at at time zone 'Asia/Taipei')::date=local_date and x.created_at<=p_at and not x.staff_created
 and x.status not in ('cancelled','canceled','expired','refunded') and x.payment_status not in ('failed','refunded')
 and not(x.payment_status='pending' and x.expires_at is not null and x.expires_at<=p_at);
 if override_used>0 then
 normal:=normal||jsonb_build_object('remaining',greatest(0,(normal->>'remaining')::integer-override_used),'used',(normal->>'used')::integer+override_used,
 'available',(normal->>'available')::boolean and (normal->>'remaining')::integer>override_used);
 if not (normal->>'available')::boolean and normal->>'reason'='available' then normal:=normal||jsonb_build_object('reason','full');end if;
 end if;
 return normal;
end $$;
create or replace function public.save_today_text_capacity(p_date date,p_enabled boolean,p_capacity integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare b uuid;today_date date:=(now() at time zone 'Asia/Taipei')::date;
begin
 if p_date is distinct from today_date then raise exception '日期已變更，請重新整理後設定今天的名額';end if;
 if p_enabled is null or p_capacity is null or p_capacity<0 then raise exception '今日總名額須為非負整數';end if;
 perform pg_advisory_xact_lock(hashtext('lin-a-sao-text-capacity'));
 perform public.sync_text_capacity_batches(now());
 select batch_id into b from public.text_capacity_today_overrides where override_date=today_date;
 if b is null and p_enabled then
  insert into public.text_capacity_batches(release_at,capacity,is_daily_override) values(now(),0,true) returning id into b;
 end if;
 if b is not null then
 insert into public.text_capacity_today_overrides(override_date,capacity,batch_id,enabled) values(today_date,p_capacity,b,p_enabled)
 on conflict(override_date) do update set capacity=excluded.capacity,enabled=excluded.enabled,updated_at=now();
 end if;
 return public.text_capacity_status(now());
end $$;
revoke all on function public.text_capacity_weekly_status(timestamptz),public.save_today_text_capacity(date,boolean,integer) from public,anon,authenticated;
grant execute on function public.save_today_text_capacity(date,boolean,integer) to service_role;
notify pgrst,'reload schema';
commit;
