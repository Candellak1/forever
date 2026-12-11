begin;

create table if not exists public.forever_state (
  id text primary key check (id = 'chat'),
  revision bigint not null default 0,
  state jsonb not null
);

alter table public.forever_state enable row level security;
revoke all on public.forever_state from public, anon, authenticated;
grant select, update on public.forever_state to service_role;

insert into public.forever_state (id, state)
values ('chat', '{"seq":0,"messages":[],"media":{}}')
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit)
values ('forever-media', 'forever-media', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

commit;
