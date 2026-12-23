begin;
create index if not exists bookings_recent_created_idx on public.bookings(created_at desc,id desc);
create index if not exists bookings_upcoming_start_idx on public.bookings(slot_start) where slot_start is not null;
commit;
