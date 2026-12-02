-- Let's Ship It - "View all" lists the latest runs first (owner request, 2 Dec 2026)
--
-- leaderboard_all now returns the 50 most recent visible runs, newest first (or that day's runs
-- when a date is given). The rank column is each run's place on ITS OWN DAY's board (same order
-- as leaderboard_today: families high to low, then the shorter run), so "#3" still means
-- "third that day". Same columns and grants as before, so the app needs no other change.
--
-- Apply after 0007 in the Supabase SQL Editor. Safe to run again. Plain ASCII on purpose.

create or replace function public.leaderboard_all(p_date date default null)
returns table (
  rank        integer,
  id          bigint,
  group_name  text,
  group_size  integer,
  mode        text,
  families    integer,
  finished_at timestamptz,
  board_date  date
)
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.day_rank, ranked.id, ranked.group_name, ranked.group_size, ranked.mode,
         ranked.families, ranked.finished_at, ranked.board_date
  from (
    select (row_number() over (partition by r.board_date
                               order by r.families desc, r.duration_sec asc, r.id asc))::integer as day_rank,
           r.id, r.group_name, r.group_size::integer as group_size, r.mode,
           r.families, r.finished_at, r.board_date
    from public.runs r
    where (p_date is null or r.board_date = p_date)
      and not r.hidden
  ) ranked
  order by ranked.finished_at desc, ranked.id desc
  limit 50;
$$;

revoke all on function public.leaderboard_all(date) from public, anon, authenticated;
grant execute on function public.leaderboard_all(date) to anon, authenticated;
