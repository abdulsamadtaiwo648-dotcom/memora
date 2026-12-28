-- MEMORA schema for Supabase. Run once in the Supabase SQL Editor.
-- Every row belongs to one signed-in user. Row-level security stops users reading or changing other users' rows.

create table if not exists public.memories (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text text not null,
  created_at timestamptz not null,
  category text not null,
  entities jsonb not null default '[]'::jsonb,
  source text not null check (source in ('voice', 'text')),
  action_id text
);

create table if not exists public.actions (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  memory_id text not null,
  title text not null,
  category text not null,
  due_at timestamptz,
  status text not null check (status in ('pending', 'done')),
  hazard boolean not null default false,
  scheduled_for timestamptz,
  notification_id text,
  created_at timestamptz not null,
  completed_at timestamptz
);

create index if not exists memories_user_idx on public.memories (user_id);
create index if not exists actions_user_idx on public.actions (user_id);

alter table public.memories enable row level security;
alter table public.actions enable row level security;

drop policy if exists "own memories" on public.memories;
create policy "own memories" on public.memories
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "own actions" on public.actions;
create policy "own actions" on public.actions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
