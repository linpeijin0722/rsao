begin;
do $$begin
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='bookings' and column_name='staff_created')
 or to_regprocedure('public.create_staff_manual_booking(jsonb)') is null then
  raise exception '請先完整執行059_text_capacity_and_staff_override.sql，再執行060';
 end if;
end $$;
-- Requires 059. No historical order is assigned to a newly released batch.
create table if not exists public.text_capacity_batches(
 id uuid primary key default gen_random_uuid(),
 release_at timestamptz not null unique,
 capacity integer not null check(capacity>=0),
 created_at timestamptz not null default now()
);
create unique index if not exists text_capacity_batches_one_per_day
 on public.text_capacity_batches (((release_at at time zone 'Asia/Taipei')::date));
create table if not exists public.text_capacity_runtime(
 id boolean primary key default true check(id),
 checked_at timestamptz not null
);
insert into public.text_capacity_runtime(id,checked_at) values(true,now()) on conflict do nothing;
alter table public.bookings add column if not exists text_capacity_batch_id uuid references public.text_capacity_batches(id);
create index if not exists bookings_text_capacity_batch_idx on public.bookings(text_capacity_batch_id);
alter table public.text_capacity_batches enable row level security;
alter table public.text_capacity_runtime enable row level security;
revoke all on public.text_capacity_batches,public.text_capacity_runtime from public,anon,authenticated;
grant all on public.text_capacity_batches,public.text_capacity_runtime to service_role;

create or replace function public.sync_text_capacity_batches(p_at timestamptz default now())
returns void language plpgsql security definer set search_path=public as $$
declare cursor_at timestamptz;s public.text_capacity_settings%rowtype;
begin
 perform pg_advisory_xact_lock(hashtext('lin-a-sao-text-capacity'));
 select checked_at into cursor_at from public.text_capacity_runtime where id=true for update;
 if p_at<=cursor_at then return;end if;
 select * into s from public.text_capacity_settings where id=true;
  insert into public.text_capacity_batches(release_at,capacity)
  select (d::date+s.release_time) at time zone 'Asia/Taipei',case when s.enabled then r.release_count else 0 end
  from generate_series((cursor_at at time zone 'Asia/Taipei')::date,(p_at at time zone 'Asia/Taipei')::date,interval '1 day') d
  join public.text_weekly_release_rules r on r.weekday=extract(isodow from d)::integer and r.enabled
  where (d::date+s.release_time) at time zone 'Asia/Taipei'>cursor_at
  and (d::date+s.release_time) at time zone 'Asia/Taipei'<=p_at
  on conflict do nothing;
 update public.text_capacity_runtime set checked_at=p_at where id=true;
end $$;

create or replace function public.text_capacity_status(p_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public as $$
declare s public.text_capacity_settings%rowtype;b public.text_capacity_batches%rowtype;
 used_count integer:=0;next_release timestamptz;
begin
 perform public.sync_text_capacity_batches(p_at);
 select * into s from public.text_capacity_settings where id=true;
 if not found then return jsonb_build_object('available',false,'reason','missing_settings','remaining',0,'released',0,'used',0);end if;
 select * into b from public.text_capacity_batches where release_at<=p_at order by release_at desc limit 1;
 if b.id is not null then
  select count(*) into used_count from public.bookings x where x.text_capacity_batch_id=b.id and not x.staff_created
  and x.status not in ('cancelled','canceled','expired','refunded') and x.payment_status not in ('failed','refunded')
  and not(x.payment_status='pending' and x.expires_at is not null and x.expires_at<=p_at);
 end if;
 select min((d::date+s.release_time) at time zone 'Asia/Taipei') into next_release
 from generate_series((p_at at time zone 'Asia/Taipei')::date,(p_at at time zone 'Asia/Taipei')::date+interval '8 days',interval '1 day') d
 join public.text_weekly_release_rules r on r.weekday=extract(isodow from d)::integer and r.enabled and r.release_count>0
 where (d::date+s.release_time) at time zone 'Asia/Taipei'>p_at
 and not exists(select 1 from public.text_capacity_batches old where (old.release_at at time zone 'Asia/Taipei')::date=d::date);
 return jsonb_build_object('available',s.enabled and b.id is not null and used_count<b.capacity,
 'reason',case when not s.enabled then 'disabled' when b.id is null then 'not_released' when used_count>=b.capacity then 'full' else 'available' end,
 'used',used_count,'released',coalesce(b.capacity,0),'remaining',case when s.enabled then greatest(0,coalesce(b.capacity,0)-used_count) else 0 end,
 'unlimited',false,'batchId',b.id,'batchReleasedAt',b.release_at,'nextReleaseAt',case when s.enabled then next_release else null end,
 'mode','weekly','releaseTime',s.release_time);
end $$;

create or replace function public.text_booking_available() returns boolean
language sql security definer set search_path=public as $$
 select coalesce((public.text_capacity_status(now())->>'available')::boolean,false);
$$;
create or replace function public.text_capacity_public_status() returns jsonb
language plpgsql security definer set search_path=public as $$
declare s jsonb;
begin
 s:=public.text_capacity_status(now());
 return jsonb_build_object('available',s->'available','remaining',s->'remaining','released',s->'released','reason',s->'reason','nextReleaseAt',s->'nextReleaseAt');
end $$;

create or replace function public.enforce_text_capacity() returns trigger
language plpgsql security definer set search_path=public as $$
declare method_code text;s jsonb;
begin
 if new.staff_created then
  if current_setting('app.staff_booking_insert',true) is distinct from 'authorized' then raise exception '手動預約只能由後台建立';end if;
  new.text_capacity_batch_id:=null;return new;
 end if;
 select code into method_code from public.consultation_methods where id=new.consultation_method_id;
 if method_code='text' then
  s:=public.text_capacity_status(now());
  if not coalesce((s->>'available')::boolean,false) then raise exception '文字諮詢目前已額滿或尚未開放';end if;
  new.text_capacity_batch_id:=(s->>'batchId')::uuid;
 else new.text_capacity_batch_id:=null;
 end if;
 return new;
end $$;

-- Freeze every release already due before accepting edits. A settings save and
-- its weekly rows are one transaction, so readers never see a partial schedule.
create or replace function public.save_weekly_text_capacity(p_enabled boolean,p_release_time time,p_weekly jsonb)
returns void language plpgsql security definer set search_path=public as $$
begin
 if p_release_time is null or jsonb_typeof(p_weekly) is distinct from 'array' then raise exception '請填寫完整每週名額';end if;
 if jsonb_array_length(p_weekly)<>7 or
 (select count(distinct (r->>'weekday')::integer) from jsonb_array_elements(p_weekly) r)<>7 or
 exists(select 1 from jsonb_array_elements(p_weekly) r where coalesce((r->>'weekday')::integer,0) not between 1 and 7 or
 coalesce((r->>'release_count')::integer,-1)<0 or jsonb_typeof(r->'enabled') is distinct from 'boolean') then
 raise exception '每週名額必須包含星期一至日，且名額為非負整數';end if;
 perform public.sync_text_capacity_batches(now());
 insert into public.text_capacity_settings(id,enabled,mode,monthly_limit,release_time,updated_at)
 values(true,p_enabled,'weekly',null,p_release_time,now())
 on conflict(id) do update set enabled=excluded.enabled,mode='weekly',monthly_limit=null,release_time=excluded.release_time,updated_at=now();
 insert into public.text_weekly_release_rules(weekday,enabled,release_count,updated_at)
 select (r->>'weekday')::integer,(r->>'enabled')::boolean,(r->>'release_count')::integer,now() from jsonb_array_elements(p_weekly) r
 on conflict(weekday) do update set enabled=excluded.enabled,release_count=excluded.release_count,updated_at=now();
end $$;
revoke all on function public.sync_text_capacity_batches(timestamptz),public.text_capacity_status(timestamptz),public.save_weekly_text_capacity(boolean,time,jsonb) from public,anon,authenticated;
grant execute on function public.text_capacity_status(timestamptz),public.save_weekly_text_capacity(boolean,time,jsonb) to service_role;
revoke all on function public.text_capacity_public_status() from public;
grant execute on function public.text_capacity_public_status(),public.text_booking_available() to anon,authenticated,service_role;
-- Monthly inputs are retired. Existing date overrides are retained but ignored.
update public.text_capacity_settings set mode='weekly',monthly_limit=null where id=true;
notify pgrst,'reload schema';
commit;
