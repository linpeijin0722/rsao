begin;
-- Server-only audit/outbox. Apply before deploying this update.
create table if not exists public.staff_message_jobs (
 id uuid primary key default gen_random_uuid(), job_key text not null unique,
 booking_id uuid not null references public.bookings(id), status text not null default 'pending',
 attempts integer not null default 0, locked_until timestamptz, sent_at timestamptz, last_error text,
 created_at timestamptz not null default now()
);
alter table public.staff_message_jobs enable row level security;
create table if not exists public.customer_edit_audit (
 id uuid primary key default gen_random_uuid(), customer_id uuid not null references public.customers(id),
 before_data jsonb not null, after_data jsonb not null, created_at timestamptz not null default now()
);
alter table public.customer_edit_audit enable row level security;

create or replace function public.claim_staff_message(p_booking_id uuid,p_key text)
returns setof public.staff_message_jobs language plpgsql security definer set search_path=public as $$
begin
 insert into staff_message_jobs(booking_id,job_key) values(p_booking_id,p_key) on conflict(job_key) do nothing;
 return query update staff_message_jobs set status='sending',attempts=attempts+1,locked_until=now()+interval '5 minutes'
 where booking_id=p_booking_id and job_key=p_key and status<>'sent' and attempts<5
 and (locked_until is null or locked_until<=now()) returning *;
end $$;

create or replace function public.unpaid_reminder_candidates()
returns table(booking_no text) language sql security definer set search_path=public as $$
 select b.booking_no::text from bookings b join customers c on c.id=b.customer_id
 left join staff_message_jobs j on j.job_key='unpaid-5h:'||b.id::text
 where b.status='pending_payment' and b.payment_status='pending' and b.expires_at>now()
 and c.line_user_id is not null and c.line_user_id<>'' and c.line_user_id not like 'WEB_%'
 and b.transfer_reported_at is null and b.payment_provider_trade_no is null
 and coalesce(b.payment_provider_type,'')<>'CREDIT_REPORTED'
 and b.created_at<=now()-interval '5 hours'
 and (case when ((b.created_at+interval '5 hours') at time zone 'Asia/Taipei')::time >= time '21:40'
 then ((((b.created_at+interval '5 hours') at time zone 'Asia/Taipei')::date+1)+time '09:40') at time zone 'Asia/Taipei'
 when ((b.created_at+interval '5 hours') at time zone 'Asia/Taipei')::time < time '08:00'
 then ((((b.created_at+interval '5 hours') at time zone 'Asia/Taipei')::date)+time '09:40') at time zone 'Asia/Taipei'
 else b.created_at+interval '5 hours' end)<=now()
 and (j.id is null or (j.status<>'sent' and j.attempts<5 and coalesce(j.locked_until,now())<=now()))
 order by b.created_at limit 100;
$$;

create or replace function public.staff_edit_customer(p_id uuid,p_before jsonb,p_after jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare current_data jsonb; result_data jsonb;
begin
 select jsonb_build_object('full_name',full_name,'gender',gender,'phone',phone,'full_address',full_address,
 'birth_date',birth_date,'lunar_birth_text',lunar_birth_text,'zodiac',zodiac,'birth_shichen',birth_shichen)
 into current_data from customers where id=p_id for update;
 if current_data is null then raise exception '找不到用戶'; end if;
 if current_data<>p_before then raise exception '用戶資料已變更，請重新開啟後再修改'; end if;
 update customers set full_name=p_after->>'full_name',gender=p_after->>'gender',phone=p_after->>'phone',
 full_address=p_after->>'full_address',birth_date=(nullif(p_after->>'birth_date',''))::date,
 lunar_birth_text=p_after->>'lunar_birth_text',zodiac=p_after->>'zodiac',birth_shichen=p_after->>'birth_shichen'
 ,updated_at=now() where id=p_id returning to_jsonb(customers.*) into result_data;
 insert into customer_edit_audit(customer_id,before_data,after_data) values(p_id,current_data,p_after);
 return result_data;
end $$;
revoke all on public.staff_message_jobs,public.customer_edit_audit from anon,authenticated;
grant all on public.staff_message_jobs,public.customer_edit_audit to service_role;
revoke all on function public.claim_staff_message(uuid,text),public.unpaid_reminder_candidates(),public.staff_edit_customer(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.claim_staff_message(uuid,text),public.unpaid_reminder_candidates(),public.staff_edit_customer(uuid,jsonb,jsonb) to service_role;

commit;
