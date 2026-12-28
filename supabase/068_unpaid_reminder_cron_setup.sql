-- 先部署程式，再執行本檔；沿用036既有Vault設定，不會立即傳送通知。
begin;
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

do $$ begin
 if not exists(select 1 from vault.decrypted_secrets where name='rsao_cron_secret' and nullif(btrim(decrypted_secret),'') is not null) then
  raise exception '尚未設定rsao_cron_secret。請在Supabase Vault新增此名稱，內容須與Vercel的CRON_SECRET完全相同，再重新執行本檔。';
 end if;
 if exists(select 1 from vault.decrypted_secrets where name='rsao_site_url' and rtrim(decrypted_secret,'/')<>'https://rsao-virid.vercel.app') then
  raise exception 'rsao_site_url須為https://rsao-virid.vercel.app，請先確認正式網站設定。';
 end if;
 if to_regprocedure('public.unpaid_reminder_candidates()') is null then raise exception '請先執行067_staff_actions_and_unpaid_reminders.sql'; end if;
end $$;

create table if not exists public.unpaid_reminder_scheduler_state(
 id boolean primary key default true check(id),last_queued_at timestamptz,last_request_id bigint,
 last_check_at timestamptz,last_result text,sent_count integer not null default 0,failed_count integer not null default 0,last_error text
);
alter table public.unpaid_reminder_scheduler_state enable row level security;
revoke all on public.unpaid_reminder_scheduler_state from public,anon,authenticated;
grant select,update on public.unpaid_reminder_scheduler_state to service_role;
insert into public.unpaid_reminder_scheduler_state(id) values(true) on conflict(id) do nothing;

create or replace function public.queue_unpaid_reminder_check()
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare request_id bigint;cron_token text;
begin
 select decrypted_secret into cron_token from vault.decrypted_secrets where name='rsao_cron_secret' limit 1;
 if nullif(btrim(cron_token),'') is null then raise exception '付款提醒排程缺少rsao_cron_secret'; end if;
 select net.http_post(url:='https://rsao-virid.vercel.app/api/cron/unpaid-reminders',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||cron_token),body:='{}'::jsonb,timeout_milliseconds:=45000) into request_id;
 update unpaid_reminder_scheduler_state set last_queued_at=now(),last_request_id=request_id where id=true;
end $$;
revoke all on function public.queue_unpaid_reminder_check() from public,anon,authenticated;

create or replace function public.unpaid_reminder_health(p_expected_secret text)
returns jsonb language sql security definer set search_path=public,pg_catalog as $$
 select jsonb_build_object(
  'scheduled',exists(select 1 from cron.job where jobname='rsao-unpaid-reminders-5h' and active and schedule='*/5 * * * *'),
  'secretMatches',coalesce(nullif(p_expected_secret,''),(chr(1)))=(select decrypted_secret from vault.decrypted_secrets where name='rsao_cron_secret' limit 1),
  'lastQueuedAt',s.last_queued_at,'lastCheckAt',s.last_check_at,'lastResult',s.last_result,
  'sentCount',s.sent_count,'failedCount',s.failed_count,'lastError',s.last_error
 ) from unpaid_reminder_scheduler_state s where s.id=true;
$$;
revoke all on function public.unpaid_reminder_health(text) from public,anon,authenticated;
grant execute on function public.unpaid_reminder_health(text) to service_role;

-- 相同名稱重複執行只會更新同一個排程，不會多建立一份。
select cron.schedule('rsao-unpaid-reminders-5h','*/5 * * * *','select public.queue_unpaid_reminder_check();');
commit;

-- 只顯示是否已建立工作，不會顯示密鑰，也不會立即傳送訊息。
select jobname,schedule,active from cron.job where jobname='rsao-unpaid-reminders-5h';
