-- Let's Ship It - session board (owner request, 20 Dec 2026)
--
-- Events run several rounds a day, so the facilitator needs the top ranks of one round. This adds
-- leaderboard_since(p_since): visible runs finished at or after p_since, ranked by families (high
-- to low), then the shorter run, top 50. Same columns as leaderboard_today. The runs table itself
-- still can't be read directly. p_since must be within the last 31 days, so the call can't be used
-- to page through old history.
--
-- Apply after 0009 in the Supabase SQL Editor. Safe to run again. Changes no data. Plain ASCII.

drop function if exists public.leaderboard_since(timestamptz);

create function public.leaderboard_since(p_since timestamptz)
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
  where p_since is not null
    and p_since >= now() - interval '31 days'
    and r.finished_at >= p_since
    and not r.hidden
  window w as (order by r.families desc, r.duration_sec asc, r.id asc)
  order by r.families desc, r.duration_sec asc, r.id asc
  limit 50;
$$;

revoke all on function public.leaderboard_since(timestamptz) from public, anon, authenticated;
grant execute on function public.leaderboard_since(timestamptz) to anon, authenticated;
