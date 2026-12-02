-- Let's Ship It - the board shows each run's time (owner request, 2 Dec 2026)
--
-- Run time is the tiebreak (families high to low, then the shorter run), so the board now shows
-- it. leaderboard_today, leaderboard_all and run_rank gain one column at the end: duration_sec.
-- Postgres can't add an output column with "create or replace", so each function is dropped and
-- recreated, then its grant is restored. Ordering is unchanged (leaderboard_all keeps 0008's
-- "newest first"). The runs table itself still can't be read directly.
--
-- Apply after 0008 in the Supabase SQL Editor. Safe to run again. Changes no data. Plain ASCII.

drop function if exists public.leaderboard_today();
drop function if exists public.leaderboard_all(date);
drop function if exists public.run_rank(bigint);

-- Today's board (SGT day), top 20.
create function public.leaderboard_today()
returns table (
  rank         integer,
  id           bigint,
  group_name   text,
  group_size   integer,
  mode         text,
  families     integer,
  finished_at  timestamptz,
  board_date   date,
  duration_sec integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select (row_number() over w)::integer, r.id, r.group_name, r.group_size::integer, r.mode,
         r.families, r.finished_at, r.board_date, r.duration_sec::integer
  from public.runs r
  where r.board_date = (now() at time zone 'Asia/Singapore')::date
    and not r.hidden
  window w as (order by r.families desc, r.duration_sec asc, r.id asc)
  order by r.families desc, r.duration_sec asc, r.id asc
  limit 20;
$$;

-- The latest 50 runs, newest first (or one SGT day's), each with its place on its own day (0008).
create function public.leaderboard_all(p_date date default null)
returns table (
  rank         integer,
  id           bigint,
  group_name   text,
  group_size   integer,
  mode         text,
  families     integer,
  finished_at  timestamptz,
  board_date   date,
  duration_sec integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select ranked.day_rank, ranked.id, ranked.group_name, ranked.group_size, ranked.mode,
         ranked.families, ranked.finished_at, ranked.board_date, ranked.duration_sec
  from (
    select (row_number() over (partition by r.board_date
                               order by r.families desc, r.duration_sec asc, r.id asc))::integer as day_rank,
           r.id, r.group_name, r.group_size::integer as group_size, r.mode,
           r.families, r.finished_at, r.board_date, r.duration_sec::integer as duration_sec
    from public.runs r
    where (p_date is null or r.board_date = p_date)
      and not r.hidden
  ) ranked
  order by ranked.finished_at desc, ranked.id desc
  limit 50;
$$;

-- One visible row plus its rank on its own day's board (pins the player's run outside the top 20).
create function public.run_rank(p_id bigint)
returns table (
  rank         integer,
  id           bigint,
  group_name   text,
  group_size   integer,
  mode         text,
  families     integer,
  finished_at  timestamptz,
  board_date   date,
  duration_sec integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select private.rank_in_day(r.id), r.id, r.group_name, r.group_size::integer, r.mode,
         r.families, r.finished_at, r.board_date, r.duration_sec::integer
  from public.runs r
  where r.id = p_id and not r.hidden;
$$;

revoke all on function public.leaderboard_today() from public, anon, authenticated;
revoke all on function public.leaderboard_all(date) from public, anon, authenticated;
revoke all on function public.run_rank(bigint) from public, anon, authenticated;
grant execute on function public.leaderboard_today() to anon, authenticated;
grant execute on function public.leaderboard_all(date) to anon, authenticated;
grant execute on function public.run_rank(bigint) to anon, authenticated;
