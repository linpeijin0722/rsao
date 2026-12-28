-- 已安裝068者執行本檔；更新同一個工作，不會新增另一個排程。
-- 僅調整檢查頻率，不會立即發送訊息。
begin;
do $$ begin
 if to_regprocedure('public.queue_unpaid_reminder_check()') is null then
  raise exception '請先執行068_unpaid_reminder_cron_setup.sql';
 end if;
end $$;
select cron.schedule('rsao-unpaid-reminders-5h','*/30 * * * *','select public.queue_unpaid_reminder_check();');
create or replace function public.unpaid_reminder_health(p_expected_secret text)
returns jsonb language sql security definer set search_path=public,pg_catalog as $$
 select jsonb_build_object(
  'scheduled',exists(select 1 from cron.job where jobname='rsao-unpaid-reminders-5h' and active and schedule='*/30 * * * *'),
  'secretMatches',coalesce(nullif(p_expected_secret,''),(chr(1)))=(select decrypted_secret from vault.decrypted_secrets where name='rsao_cron_secret' limit 1),
  'lastQueuedAt',s.last_queued_at,'lastCheckAt',s.last_check_at,'lastResult',s.last_result,
  'sentCount',s.sent_count,'failedCount',s.failed_count,'lastError',s.last_error
 ) from unpaid_reminder_scheduler_state s where s.id=true;
$$;
revoke all on function public.unpaid_reminder_health(text) from public,anon,authenticated;
grant execute on function public.unpaid_reminder_health(text) to service_role;


commit;
select jobname,schedule,active from cron.job where jobname='rsao-unpaid-reminders-5h';
