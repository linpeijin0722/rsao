begin;
create table if not exists public.booking_special_notes(
 booking_id uuid primary key references public.bookings(id) on delete cascade,
 content text not null check(length(content)<=5000),
 pending boolean not null default false,
 revision integer not null default 1,
 updated_at timestamptz not null default now(),
 check(not pending or length(trim(content))>0)
);
alter table public.booking_special_notes enable row level security;
revoke all on public.booking_special_notes from public,anon,authenticated;
grant all on public.booking_special_notes to service_role;
create or replace function public.save_booking_special_note(p_booking_id uuid,p_content text,p_pending boolean,p_revision integer)
returns setof public.booking_special_notes language plpgsql set search_path=public as $$
begin
 if p_revision=0 then
  return query insert into public.booking_special_notes as n(booking_id,content,pending) values(p_booking_id,p_content,p_pending)
  on conflict do nothing returning n.*;
 else
  return query update public.booking_special_notes n set content=p_content,pending=p_pending,revision=n.revision+1,updated_at=now()
  where n.booking_id=p_booking_id and n.revision=p_revision returning n.*;
 end if;
end $$;
revoke all on function public.save_booking_special_note(uuid,text,boolean,integer) from public,anon,authenticated;
grant execute on function public.save_booking_special_note(uuid,text,boolean,integer) to service_role;
notify pgrst,'reload schema';
commit;
