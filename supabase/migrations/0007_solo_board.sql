-- Let's Ship It - solo leaderboard (owner decision, 2 Dec 2026)
--
-- Team play is gone: every run is one player on one phone, ranked by the nickname they typed.
-- The table keeps its columns, so the public functions and grants don't change:
--   * group_name   now holds the player's nickname (same filter: 0005, 0006);
--   * group_size   is always 1;
--   * mode         is always 'booth' (legacy, unread).
--
-- FIRST RUN ONLY: deletes every team row, so the board starts fresh (owner approved). A marker
-- in private.settings makes re-running this file safe: it never deletes solo rows.
--
-- Apply after 0006 in the Supabase SQL Editor, BEFORE deploying the solo app (until then the
-- server refuses solo runs). Safe to re-run.

do $$
begin
  if not exists (select 1 from private.settings where key = 'solo_board_since') then
    delete from public.runs;
    insert into private.settings (key, value) values ('solo_board_since', now()::text);
  end if;
end;
$$;

alter table public.runs drop constraint if exists runs_group_size_range;
alter table public.runs add constraint runs_group_size_range check (group_size = 1);

comment on table public.runs is
  'One row per finished solo run. group_name holds the nickname, the only player text. No other personal data.';

-- submit_run as in 0005, but for one player. CREATE OR REPLACE keeps its owner and grants.
create or replace function public.submit_run(
  p_group_token  uuid,
  p_group_name   text,
  p_group_size   integer,
  p_mode         text,
  p_families     integer,
  p_duration_sec integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_group_name, '')), '\s+', ' ', 'g');
  v_id   bigint;
  v_min_duration integer := 180;  -- anti-cheat: 3 minutes (0002)
begin
  if p_group_token is null then
    raise exception 'invalid_token' using errcode = '22023';
  end if;

  -- Idempotency first, so retries of an accepted run never hit the rate limit.
  select id into v_id from public.runs where group_token = p_group_token;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'rank_today', private.rank_in_day(v_id));
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 20 or v_name ~ '[[:cntrl:]]'
     or v_name ~ '[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]' or private.name_blocked(v_name) then
    raise exception 'invalid_group_name' using errcode = '22023';
  end if;
  if p_group_size is null or p_group_size <> 1 then
    raise exception 'invalid_group_size' using errcode = '22023';
  end if;
  if p_mode is null or p_mode not in ('booth', 'full') then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  if p_families is null or p_families not between 0 and 1200 then
    raise exception 'invalid_families' using errcode = '22023';
  end if;
  if p_duration_sec is null
     or p_duration_sec > 3600
     or p_duration_sec < v_min_duration then
    raise exception 'invalid_duration' using errcode = '22023';
  end if;

  -- Global rate limit (no per-client data): max 30 new runs per 60 s.
  perform pg_advisory_xact_lock(hashtext('ship_it_submit_run'));
  if (select count(*) from public.runs where finished_at > now() - interval '60 seconds') >= 30 then
    raise exception 'rate_limited' using errcode = 'PT429';
  end if;

  insert into public.runs (group_token, group_name, group_size, mode, families, duration_sec)
  values (p_group_token, v_name, 1, p_mode, p_families, p_duration_sec)
  on conflict (group_token) do nothing
  returning id into v_id;

  if v_id is null then
    -- Lost a race with a concurrent retry of the same token.
    select id into v_id from public.runs where group_token = p_group_token;
  end if;

  return jsonb_build_object('id', v_id, 'rank_today', private.rank_in_day(v_id));
end;
$$;
