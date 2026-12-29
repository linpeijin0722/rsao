begin;
alter table public.customers add column if not exists email text;
alter table public.customers drop constraint if exists customers_email_length;
alter table public.customers add constraint customers_email_length check(email is null or char_length(email)<=254);
notify pgrst,'reload schema';
commit;
