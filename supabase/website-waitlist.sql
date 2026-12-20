-- Swich Remit — let the WEBSITE save sign-ups to the same `waitlist` table as the app.
-- Run once in Supabase > SQL Editor. Safe to run before or after the app's schema.sql, and safe to run twice.

-- 1. Table (same columns as the app; created here only if it doesn't exist yet)
create table if not exists public.waitlist (
  id                      bigint generated always as identity primary key,
  user_id                 uuid unique default auth.uid() references auth.users(id) on delete cascade,
  email                   text not null,
  full_name               text not null,
  city                    text not null,
  profile_type            text not null check (profile_type in ('freelancer','remote','business')),
  platforms               text[],
  services                text[],
  company_ntn             text,
  avg_incoming_amount     text not null,
  monthly_incoming_txns   text not null,
  monthly_pkr_withdrawals text not null,
  pseb_registered         boolean not null,
  withdrawal_bank         text not null,
  collection_regions      text[] not null,
  needs_virtual_card      boolean,
  confirmation_sent_at    timestamptz,
  created_at              timestamptz not null default now()
);
alter table public.waitlist enable row level security;

-- 2. Website rows have no signed-in user yet (email verification comes later)
alter table public.waitlist alter column user_id drop not null;

-- 3. Where the sign-up came from, and whether the email has been verified
alter table public.waitlist add column if not exists source text not null default 'app';
alter table public.waitlist add column if not exists email_verified boolean not null default false;
do $$ begin
  alter table public.waitlist add constraint waitlist_source_check check (source in ('app','web'));
exception when duplicate_object then null; end $$;
-- App sign-ups are verified by the 6-digit email code
update public.waitlist set email_verified = true where source = 'app' and user_id is not null;

-- 4. One entry per email address, whether it came from the app or the website.
--    (The app already treats this "duplicate" error as "you're already on the list".)
create unique index if not exists waitlist_email_unique on public.waitlist (lower(email));

-- 5. Public counter for the app and the website: 1,825 + all sign-ups.
--    This replaces the app's version (base 1,267). Also change BASE in the app's send-confirmation Edge Function.
create or replace function public.waitlist_status()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'count',    1825 + (select count(*) from waitlist),
    'position', (select 1825 + (select count(*) from waitlist w where w.id <= me.id)
                 from waitlist me where me.user_id = auth.uid())
  );
$$;
grant execute on function public.waitlist_status() to anon, authenticated;

-- 6. Team view for exports, now with source and email_verified
drop view if exists public.waitlist_export;
create view public.waitlist_export
with (security_invoker = true) as
select id, created_at, source, email_verified, full_name, email, city, profile_type,
       array_to_string(platforms, ', ') as platforms,
       array_to_string(services, ', ') as services,
       company_ntn, avg_incoming_amount, monthly_incoming_txns, monthly_pkr_withdrawals,
       pseb_registered, withdrawal_bank, array_to_string(collection_regions, ', ') as collection_regions,
       needs_virtual_card, confirmation_sent_at
from public.waitlist
order by id;

-- No new policies are needed: the website writes through its server function with the
-- service_role key, which Supabase lets past row-level security. Browsers never get that key.
