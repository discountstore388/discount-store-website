-- Discount Store 388: website visitor counting + product "added" date.
-- Run this whole file once in the SQL Editor of the website Supabase project:
-- https://supabase.com/dashboard/project/xwmounjdjzygzjzxstmd/sql/new
-- It is safe to run again.

-- 1) Visitors: one row per browser per day (Pakistan time)
create table if not exists public.ds_visit_days (
  day date not null,
  visitor text not null,
  views integer not null default 1,
  mobile boolean not null default false,
  primary key (day, visitor)
);
alter table public.ds_visit_days enable row level security;  -- no direct access; only the two functions below

alter table public.ds_visit_days add column if not exists city text;  -- approximate city only, no IP address
drop function if exists public.ds_visit(text, boolean);

create or replace function public.ds_visit(v text, m boolean default false, c text default null)
returns void language sql security definer set search_path = public as $$
  insert into ds_visit_days (day, visitor, mobile, city)
  select (now() at time zone 'Asia/Karachi')::date, v, coalesce(m, false), nullif(left(trim(c), 60), '')
  where length(v) between 8 and 64
  on conflict (day, visitor) do update
    set views = ds_visit_days.views + 1, city = coalesce(excluded.city, ds_visit_days.city);
$$;

create or replace function public.ds_visit_stats()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t date := (now() at time zone 'Asia/Karachi')::date;
  m date := date_trunc('month', (now() at time zone 'Asia/Karachi'))::date;
  result jsonb;
begin
  if coalesce(auth.jwt() ->> 'email', '') <> 'ahtishamtariq33@gmail.com' then
    raise exception 'Only the store admin can see visitor numbers';
  end if;

  with periods(k, a, b) as (values
    ('today', t, t), ('yesterday', t - 1, t - 1), ('week', t - 6, t),
    ('month', m, t), ('last_month', (m - interval '1 month')::date, m - 1), ('all', date '2000-01-01', t))
  select jsonb_object_agg(k, jsonb_build_object(
    'visitors', (select count(distinct visitor) from ds_visit_days where day between a and b),
    'views', (select coalesce(sum(views), 0) from ds_visit_days where day between a and b)))
  into result from periods;

  return result || jsonb_build_object(
    'cities_today', (select coalesce(jsonb_agg(x order by x.visitors desc, x.label), '[]'::jsonb) from (
      select coalesce(city, 'Unknown') as label, count(distinct visitor) as visitors, sum(views) as views
      from ds_visit_days where day = t group by 1) x),
    'cities', (select coalesce(jsonb_agg(x order by x.visitors desc, x.label), '[]'::jsonb) from (
      select coalesce(city, 'Unknown') as label, count(distinct visitor) as visitors, sum(views) as views
      from ds_visit_days where day > t - 30 group by 1) x),
    'days', (select coalesce(jsonb_agg(x order by x.label desc), '[]'::jsonb) from (
      select to_char(day, 'YYYY-MM-DD') as label, count(*) as visitors, sum(views) as views,
             count(*) filter (where mobile) as mobile
      from ds_visit_days where day > t - 30 group by day) x),
    'months', (select coalesce(jsonb_agg(x order by x.label desc), '[]'::jsonb) from (
      select to_char(day, 'YYYY-MM') as label, count(distinct visitor) as visitors, sum(views) as views,
             count(distinct visitor) filter (where mobile) as mobile
      from ds_visit_days where day >= (m - interval '11 months')::date group by 1) x));
end $$;

revoke all on function public.ds_visit(text, boolean, text) from public;
revoke all on function public.ds_visit_stats() from public, anon;
grant execute on function public.ds_visit(text, boolean, text) to anon, authenticated;
grant execute on function public.ds_visit_stats() to authenticated;

-- 2) New Arrivals: remember when each product was added from now on
alter table public.ds_over add column if not exists added_at timestamptz;
alter table public.ds_over alter column added_at set default now();
update public.ds_over o set added_at = q.published_at
from public.ds_publish_queue q
where q.published_product_id = o.id and o.added_at is null and o.id like 'web-%';

notify pgrst, 'reload schema';
