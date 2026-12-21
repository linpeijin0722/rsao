begin;
alter table public.bookings add column if not exists transfer_resolution jsonb;
comment on column public.bookings.transfer_resolution is 'Staff acknowledgement of one specific late payment proof; never confirms payment or restores booking capacity.';
notify pgrst,'reload schema';
commit;
