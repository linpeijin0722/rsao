-- 執行073、設定Vercel並重新部署後，再執行本檔。不會立即核帳。
begin;
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;
do $$ begin
 if to_regprocedure('public.bank_mail_reconcile(uuid)') is null then raise exception '請先執行073_yahoo_bank_reconciliation.sql';end if;
 if not exists(select 1 from vault.decrypted_secrets where name='rsao_cron_secret' and nullif(btrim(decrypted_secret),'') is not null) then raise exception '請先在Vault設定rsao_cron_secret，內容須與Vercel現有CRON_SECRET相同';end if;
end $$;
create or replace function public.queue_bank_mail_check()
returns void language plpgsql security definer set search_path=public,pg_catalog as $$
declare token text;
begin
 if not exists(select 1 from bank_mail_settings where id and enabled) then return;end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='rsao_cron_secret' limit 1;
 if nullif(btrim(token),'') is null then return;end if;
 perform net.http_post(url:='https://rsao-virid.vercel.app/api/cron/bank-mail',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),body:='{}'::jsonb,timeout_milliseconds:=55000);
end $$;
create or replace function public.bank_mail_health(p_expected_secret text)
returns jsonb language sql security definer set search_path=public,pg_catalog as $$
 select jsonb_build_object('scheduled',exists(select 1 from cron.job where jobname='rsao-yahoo-bank-mail' and active and schedule='*/5 * * * *'),
 'secretMatches',coalesce(nullif(p_expected_secret,''),chr(1))=(select decrypted_secret from vault.decrypted_secrets where name='rsao_cron_secret' limit 1));
$$;
revoke all on function public.queue_bank_mail_check(),public.bank_mail_health(text) from public,anon,authenticated;
grant execute on function public.bank_mail_health(text) to service_role;
select cron.schedule('rsao-yahoo-bank-mail','*/5 * * * *','select public.queue_bank_mail_check();');
commit;
select jobname,schedule,active from cron.job where jobname='rsao-yahoo-bank-mail';
