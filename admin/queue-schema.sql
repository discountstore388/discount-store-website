-- Discount Store Website Admin: Pending Website Queue
-- Run this file in the SQL Editor of the website Supabase project:
-- https://supabase.com/dashboard/project/xwmounjdjzygzjzxstmd/sql/new
create extension if not exists pgcrypto;

create table if not exists public.ds_publish_queue (
  id uuid primary key default gen_random_uuid(),
  source_product_id text,
  product_name text not null,
  category text not null default 'Other',
  website_price numeric(12,2) not null default 0 check (website_price >= 0),
  description text,
  specs text,
  images jsonb not null default '[]'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','published')),
  published_product_id text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ds_publish_queue_status_created_idx
  on public.ds_publish_queue(status, created_at desc);

alter table public.ds_publish_queue enable row level security;

drop policy if exists "Authenticated admins can manage website queue" on public.ds_publish_queue;
create policy "Authenticated admins can manage website queue"
  on public.ds_publish_queue
  for all
  to authenticated
  using ((auth.jwt() ->> 'email') = 'ahtishamtariq33@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'ahtishamtariq33@gmail.com');

grant select, insert, update, delete on public.ds_publish_queue to authenticated;
