-- TanaTracker schema for Supabase SQL Editor
-- Run this script once in the target project.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.profiles drop constraint if exists profiles_username_normalized;
alter table public.profiles drop constraint if exists profiles_username_trimmed;
alter table public.profiles
  add constraint profiles_username_trimmed check (username = btrim(username));

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cat text not null,
  name text not null,
  type text not null check (type in ('buy', 'sell')),
  date date not null,
  amount numeric not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists transactions_user_date_idx
  on public.transactions (user_id, date desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists transactions_set_updated_at on public.transactions;
create trigger transactions_set_updated_at
before update on public.transactions
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    btrim(coalesce(new.raw_user_meta_data ->> 'username', ''))
  )
  on conflict (id) do update
    set username = excluded.username,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "Users can select their profile" on public.profiles;
create policy "Users can select their profile"
on public.profiles for select to authenticated
using (auth.uid() = id);

drop policy if exists "Users can insert their profile" on public.profiles;
create policy "Users can insert their profile"
on public.profiles for insert to authenticated
with check (auth.uid() = id);

drop policy if exists "Users can update their profile" on public.profiles;
create policy "Users can update their profile"
on public.profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "Users can delete their profile" on public.profiles;
create policy "Users can delete their profile"
on public.profiles for delete to authenticated
using (auth.uid() = id);

drop policy if exists "Users can select their transactions" on public.transactions;
create policy "Users can select their transactions"
on public.transactions for select to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their transactions" on public.transactions;
create policy "Users can insert their transactions"
on public.transactions for insert to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their transactions" on public.transactions;
create policy "Users can update their transactions"
on public.transactions for update to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their transactions" on public.transactions;
create policy "Users can delete their transactions"
on public.transactions for delete to authenticated
using (auth.uid() = user_id);

revoke all on public.profiles from anon;
revoke all on public.transactions from anon;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
