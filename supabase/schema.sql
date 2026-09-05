-- badumching: one planner document per signed-in user.
-- Run this once in the Supabase SQL editor (or `supabase db push`).

create table if not exists public.planners (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.planners enable row level security;

-- Each user reads and writes only their own row.
create policy "planners: own row" on public.planners
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Realtime pushes a user's saves to their other open devices.
alter publication supabase_realtime add table public.planners;
