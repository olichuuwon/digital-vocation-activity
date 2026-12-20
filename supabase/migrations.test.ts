// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import blocklist from '../src/content/blocklist.json';
import { allGeneratedNames, checkNickname } from '../src/net/moderation';

/**
 * Applies supabase/migrations/*.sql (in order) to an in-process Postgres (PGlite) set up like
 * a Supabase project, then acts as the `anon` role to prove what the public key can and
 * can't do. Default privileges are set to the WORST case (everything auto-granted to anon)
 * so the migration's explicit revokes are what keep the table safe.
 */
const read = (f: string) => readFileSync(fileURLToPath(new URL(`./migrations/${f}`, import.meta.url)), 'utf8');
/** Every migration, in order (as Supabase applies them). */
const TEAM_ERA = ['0001_runs.sql', '0002_min_duration.sql', '0004_passphrase.sql', '0005_name_filter.sql', '0006_blocklist_refresh.sql'];
const migration = [...TEAM_ERA, '0007_solo_board.sql', '0008_latest_first.sql', '0009_board_run_time.sql', '0010_session_board.sql'].map(read).join('\n');

const SUPABASE_LIKE_SETUP = `
  create role anon nologin;
  create role authenticated nologin;
  create schema extensions;
  grant usage on schema extensions to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

/** The facilitator passphrase (0004); still called PIN in the functions' names. */
const PIN = 'kingfisher booth 2026';
let db: PGlite;
let tokenSeq = 0;
const token = () => `00000000-0000-4000-8000-${String(++tokenSeq).padStart(12, '0')}`;

interface SubmitArgs {
  token?: string;
  name?: string;
  size?: number;
  mode?: string;
  families?: number;
  duration?: number;
}

async function asAnon<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec('set role anon');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

async function submit(a: SubmitArgs = {}) {
  const res = await db.query<{ r: { id: number; rank_today: number | null } }>(
    'select public.submit_run($1::uuid, $2, $3, $4, $5, $6) as r',
    [a.token ?? token(), a.name ?? 'Swift Kingfisher', a.size ?? 1, a.mode ?? 'booth', a.families ?? 800, a.duration ?? 600],
  );
  return res.rows[0]!.r;
}

const anonSubmit = (a: SubmitArgs = {}) => asAnon(() => submit(a));

async function errorOf(p: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await p;
  } catch (e) {
    return e as { code?: string; message: string };
  }
  throw new Error('expected an error');
}

/** Insert as the table owner (bypasses RLS) to set up past days or bulk rows. */
async function seed(rows: { name: string; families: number; duration?: number; finishedAt?: string; hidden?: boolean }[]) {
  for (const r of rows) {
    await db.query(
      `insert into public.runs (group_token, group_name, group_size, mode, families, duration_sec, finished_at, hidden)
       values ($1::uuid, $2, 1, 'booth', $3, $4, coalesce($5::timestamptz, now()), $6)`,
      [token(), r.name, r.families, r.duration ?? 600, r.finishedAt ?? null, r.hidden ?? false],
    );
  }
}

type BoardRow = { rank: number; id: number; group_name: string; families: number; board_date: string; duration_sec: number };
const today = () => asAnon(async () => (await db.query<BoardRow>('select *, board_date::text as board_date from public.leaderboard_today()')).rows);
const allTime = (date?: string) =>
  asAnon(async () =>
    (await db.query<BoardRow>('select *, board_date::text as board_date from public.leaderboard_all($1::date)', [date ?? null])).rows,
  );

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_LIKE_SETUP);
  await db.exec(migration);
  await db.exec(migration); // idempotent: a second paste must not fail
  await db.query('select private.set_facilitator_pin($1)', [PIN]);
}, 60_000);

beforeEach(async () => {
  await db.exec('reset role; truncate public.runs; truncate private.pin_failures;');
});

afterAll(async () => {
  await db?.close();
});

describe('submit_run', () => {
  it('inserts a run and returns its id and rank today', async () => {
    const r = await anonSubmit({ families: 900 });
    expect(r.id).toBeGreaterThan(0);
    expect(r.rank_today).toBe(1);
    const rows = await today();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rank: 1, group_name: 'Swift Kingfisher', families: 900 });
  });

  it('is idempotent per group token (retries return the same row)', async () => {
    const t = token();
    const a = await anonSubmit({ token: t, families: 700 });
    const b = await anonSubmit({ token: t, families: 1200, name: 'Changed' });
    expect(b.id).toBe(a.id);
    const rows = await today();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ families: 700, group_name: 'Swift Kingfisher' });
  });

  it('trims and collapses whitespace in the group name', async () => {
    await anonSubmit({ name: '  Bold   Merlion ' });
    expect((await today())[0]!.group_name).toBe('Bold Merlion');
  });

  it.each([
    ['families 1201', { families: 1201 }, 'invalid_families'],
    ['negative families', { families: -1 }, 'invalid_families'],
    ['a team (size 2)', { size: 2 }, 'invalid_group_size'],
    ['a team (size 4)', { size: 4 }, 'invalid_group_size'],
    ['under 3 min', { mode: 'booth', duration: 179 }, 'invalid_duration'],
    ['under 3 min (legacy full mode)', { mode: 'full', duration: 179 }, 'invalid_duration'],
    ['over 60 min', { duration: 3601 }, 'invalid_duration'],
    ['21-char name', { name: 'A'.repeat(21) }, 'invalid_group_name'],
    ['blank name', { name: '   ' }, 'invalid_group_name'],
    ['control chars', { name: 'Bad\u0007Name' }, 'invalid_group_name'],
    ['zero-width chars', { name: 'Ru\u200Bde' }, 'invalid_group_name'],
    ['bidi override', { name: '\u202Eemaneman' }, 'invalid_group_name'],
    ['unknown mode', { mode: 'quick' }, 'invalid_mode'],
  ])('rejects %s', async (_label, args, message) => {
    const e = await errorOf(anonSubmit(args));
    expect(e.code).toBe('22023');
    expect(e.message).toBe(message);
    expect(await today()).toHaveLength(0);
  });

  it('accepts the exact bounds', async () => {
    await anonSubmit({ families: 1200, mode: 'booth', duration: 180, name: 'B'.repeat(20) });
    await anonSubmit({ families: 0, mode: 'full', duration: 3600 });
    expect(await today()).toHaveLength(2);
  });

  it('rate-limits after 30 new runs in 60 s, but still answers retries of accepted runs', async () => {
    const t = token();
    await anonSubmit({ token: t });
    await seed(Array.from({ length: 29 }, (_, i) => ({ name: `Bulk ${i}`, families: 100 })));
    const e = await errorOf(anonSubmit());
    expect(e.code).toBe('PT429');
    expect(e.message).toBe('rate_limited');
    await expect(anonSubmit({ token: t })).resolves.toHaveProperty('id');
  });

  it('allows submissions again once the window has passed', async () => {
    const old = new Date(Date.now() - 61_000).toISOString();
    await seed(Array.from({ length: 30 }, (_, i) => ({ name: `Old ${i}`, families: 100, finishedAt: old })));
    await expect(anonSubmit()).resolves.toHaveProperty('id');
  });
});

describe('RLS and grants block tampering', () => {
  it('refuses direct INSERT, UPDATE and DELETE on runs', async () => {
    const { id } = await anonSubmit();
    await asAnon(async () => {
      const ins = await errorOf(
        db.query(`insert into public.runs (group_token, group_name, group_size, mode, families, duration_sec)
                  values (gen_random_uuid(), 'Cheaters', 2, 'booth', 1200, 600)`),
      );
      expect(ins.code).toBe('42501');
      expect((await errorOf(db.query('update public.runs set families = 1200'))).code).toBe('42501');
      expect((await errorOf(db.query('update public.runs set hidden = true where id = $1', [id]))).code).toBe('42501');
      expect((await errorOf(db.query('delete from public.runs'))).code).toBe('42501');
      expect((await errorOf(db.query('truncate public.runs'))).code).toBe('42501');
    });
    expect(await today()).toHaveLength(1);
  });

  it('refuses selecting group_token, duration_sec, hidden and select *', async () => {
    await anonSubmit();
    await asAnon(async () => {
      for (const col of ['group_token', 'duration_sec', 'hidden', '*']) {
        expect((await errorOf(db.query(`select ${col} from public.runs`))).code).toBe('42501');
      }
      const ok = await db.query('select id, group_name, group_size, mode, families, finished_at, board_date from public.runs');
      expect(ok.rows).toHaveLength(1);
    });
  });

  it('hides hidden rows from direct selects and every board', async () => {
    await seed([
      { name: 'Visible', families: 500 },
      { name: 'Rude Name', families: 1000, hidden: true },
    ]);
    const hiddenId = (await db.query<{ id: number }>(`select id from public.runs where group_name = 'Rude Name'`)).rows[0]!.id;
    const direct = await asAnon(async () => (await db.query<{ group_name: string }>('select group_name from public.runs')).rows);
    expect(direct.map((r) => r.group_name)).toEqual(['Visible']);
    expect((await today()).map((r) => r.group_name)).toEqual(['Visible']);
    expect((await allTime()).map((r) => r.group_name)).toEqual(['Visible']);
    expect((await today())[0]!.rank).toBe(1);
    const rank = await asAnon(async () => (await db.query('select * from public.run_rank($1)', [hiddenId])).rows);
    expect(rank).toHaveLength(0);
  });

  it('keeps the private schema and its helpers out of reach', async () => {
    await asAnon(async () => {
      expect((await errorOf(db.query('select * from private.settings'))).code).toBe('42501');
      expect((await errorOf(db.query('select * from private.pin_failures'))).code).toBe('42501');
      expect((await errorOf(db.query(`select private.set_facilitator_pin('0000')`))).code).toBe('42501');
      expect((await errorOf(db.query(`select private.check_pin('0000')`))).code).toBe('42501');
    });
  });

  it('keeps private functions refused even if anon somehow gets USAGE on the schema', async () => {
    await db.exec('grant usage on schema private to anon');
    try {
      await asAnon(async () => {
        expect((await errorOf(db.query(`select private.set_facilitator_pin('000000')`))).code).toBe('42501');
        expect((await errorOf(db.query(`select private.check_pin('000000')`))).code).toBe('42501');
        expect((await errorOf(db.query('select * from private.settings'))).code).toBe('42501');
      });
    } finally {
      await db.exec('revoke usage on schema private from anon');
    }
  });

  it('does not let anon call nextval on the id sequence', async () => {
    await asAnon(async () => {
      expect((await errorOf(db.query(`select nextval('public.runs_id_seq')`))).code).toBe('42501');
    });
  });
});

describe('facilitator PIN', () => {
  const setHidden = (id: number, hidden: boolean, pin: string) =>
    asAnon(async () =>
      (await db.query<{ r: { status: string } }>('select public.set_run_hidden($1, $2, $3) as r', [id, hidden, pin])).rows[0]!.r.status,
    );
  const hostList = (pin: string) =>
    asAnon(async () =>
      (await db.query<{ r: { status: string; rows: { id: number; hidden: boolean }[] } }>('select public.host_list_recent($1) as r', [pin]))
        .rows[0]!.r,
    );

  it('rejects a wrong PIN and changes nothing', async () => {
    const { id } = await anonSubmit();
    expect(await setHidden(id, true, '000000')).toBe('wrong_pin');
    expect(await today()).toHaveLength(1);
    expect((await hostList('111111')).status).toBe('wrong_pin');
    expect((await hostList('111111')).rows).toEqual([]);
  });

  it('hides and unhides with the correct PIN; host list shows hidden rows', async () => {
    const { id } = await anonSubmit({ name: 'Bold Merlion' });
    expect(await setHidden(id, true, PIN)).toBe('ok');
    expect(await today()).toHaveLength(0);
    const list = await hostList(PIN);
    expect(list.status).toBe('ok');
    expect(list.rows).toEqual([expect.objectContaining({ id, hidden: true, group_name: 'Bold Merlion' })]);
    expect(list.rows[0]).not.toHaveProperty('group_token');
    expect(list.rows[0]).not.toHaveProperty('duration_sec');
    expect(await setHidden(id, false, PIN)).toBe('ok');
    expect(await today()).toHaveLength(1);
    expect(await setHidden(999_999, true, PIN)).toBe('not_found');
  });

  it('locks out after 20 wrong PINs in 10 minutes, even for the right PIN, then recovers', async () => {
    const { id } = await anonSubmit();
    for (let i = 0; i < 20; i++) expect(await setHidden(id, true, '999999')).toBe('wrong_pin');
    expect(await setHidden(id, true, PIN)).toBe('locked');
    expect((await hostList(PIN)).status).toBe('locked');
    expect(await today()).toHaveLength(1);
    // Simulate the window passing (only timestamps are stored).
    await db.exec(`update private.pin_failures set failed_at = now() - interval '11 minutes'`);
    expect(await setHidden(id, true, PIN)).toBe('ok');
  });

  it('only stores failure timestamps', async () => {
    const cols = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'private' and table_name = 'pin_failures'`,
    );
    expect(cols.rows.map((c) => c.column_name)).toEqual(['failed_at']);
  });

  it('owner setter takes a 12–64 character passphrase, and nothing weaker', async () => {
    const bad = ['1234', '482913', '12345678', 'eleven char', ' padded passphrase ', 'tab\tin the middle', 'x'.repeat(65), '🐦'.repeat(19)];
    for (const p of bad) expect((await errorOf(db.query('select private.set_facilitator_pin($1)', [p]))).code, p).toBe('22023');
    await db.query('select private.set_facilitator_pin($1)', ['merlion at the booth!']);
    expect((await hostList('merlion at the booth!')).status).toBe('ok');
    await db.query('select private.set_facilitator_pin($1)', [PIN]); // back to the suite's passphrase
  });

  it('0004 hardens a project set up from the weak draft (4-digit PINs allowed)', async () => {
    // Simulate the early draft of the setter, as an older live project might still have.
    await db.exec(`create or replace function private.set_facilitator_pin(p_pin text) returns void
      language plpgsql security definer set search_path = '' as $$
      begin
        insert into private.settings (key, value)
        values ('facilitator_pin_hash', extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
        on conflict (key) do update set value = excluded.value;
      end; $$;`);
    await db.query(`select private.set_facilitator_pin('1234')`);
    // The old PIN still works until a passphrase is set (no lock-out on upgrade)...
    await db.exec(read('0004_passphrase.sql'));
    expect((await hostList('1234')).status).toBe('ok');
    // ...but only passphrases can be set from now on.
    expect((await errorOf(db.query(`select private.set_facilitator_pin('1234')`))).code).toBe('22023');
    await db.query('select private.set_facilitator_pin($1)', [PIN]); // back to the suite's PIN
  });
});

describe('server-side name filter (0005)', () => {
  const blocked = async (name: string) =>
    (await db.query<{ b: boolean }>('select private.name_blocked($1) as b', [name])).rows[0]!.b;

  it('holds exactly the blocklist the game uses', async () => {
    const { rows } = await db.query<{ kind: string; term: string }>("select kind, term from private.blocked_terms where term = any($1)", [
      [...blocklist.anywhere, ...blocklist.words],
    ]);
    expect(rows.filter((r) => r.kind === 'anywhere').map((r) => r.term).sort()).toEqual([...blocklist.anywhere].sort());
    expect(rows.filter((r) => r.kind === 'words').map((r) => r.term).sort()).toEqual([...blocklist.words].sort());
  });

  it('agrees with the game filter', async () => {
    const names = [
      'fuuuuck squad', '$hit', 'Kan Ni Na', 'KNN', 'c b', 'C.B.', 'Pukimak', 'Lan Jiao Team', 'Nabeh', 'Big Cocks', 'sohai',
      'Ass', 'bitches', 'Fück Team', 'fk', 'FK Team', 'fk off', 'fking', 'fkin crew', 'fcuk', 'fuq', 'mofo', 'ＦＵＣＫ', 'Team 42', 'Sh1t Happens', 'Rejoin ４',
      'Grass Hoppers', 'Peacock Power', 'Snorkeling Squad', 'Crisis Crew', 'Thorny Otter', 'Bass Boosters', 'Cockatoo Crew',
      'Scrapers', 'Kanbo', 'Scunthorpe', 'Bold Merlion', 'Class Act', 'Assist Squad', 'Kiwi', 'Durian',
    ];
    for (const name of names) expect([name, await blocked(name)]).toEqual([name, checkNickname(name) !== null]);
  });

  it('accepts every suggested nickname', async () => {
    const names = allGeneratedNames();
    const { rows } = await db.query<{ n: string }>('select n from unnest($1::text[]) n where private.name_blocked(n)', [names]);
    expect(rows).toEqual([]);
  });

  it('submit_run refuses a blocked or numbered name sent straight to the API', async () => {
    for (const name of ['Big Cocks', 'Team 42']) {
      const e = await errorOf(anonSubmit({ name }));
      expect(e.message).toContain('invalid_group_name');
    }
    await expect(anonSubmit({ name: 'Peacock Crew' })).resolves.toHaveProperty('id');
  });

  it('keeps the filter and its terms out of reach of the public key', async () => {
    const e = await errorOf(asAnon(() => db.query("select private.name_blocked('x')")));
    expect(e.message).toMatch(/permission denied/);
  });
});

describe('solo board (0007)', () => {
  // Windows PowerShell's Get-Content | Set-Clipboard garbles non-ASCII, breaking the pasted regex.
  it('0007 is plain ASCII, so copying it into the SQL Editor cannot garble it', () => {
    expect([...read('0007_solo_board.sql')].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  });

  it('clears the team board once, then never deletes solo runs when pasted again', async () => {
    const fresh = await PGlite.create({ extensions: { pgcrypto } });
    try {
      await fresh.exec(SUPABASE_LIKE_SETUP);
      await fresh.exec(TEAM_ERA.map(read).join('\n'));
      await fresh.query(
        `insert into public.runs (group_token, group_name, group_size, mode, families, duration_sec)
         values ($1::uuid, 'Old Team', 3, 'booth', 900, 600)`,
        [token()],
      );
      const count = async () => (await fresh.query<{ n: number }>('select count(*)::int as n from public.runs')).rows[0]!.n;
      await fresh.exec(read('0007_solo_board.sql'));
      expect(await count()).toBe(0);
      await fresh.query("select public.submit_run($1::uuid, 'Solo Star', 1, 'booth', 800, 600)", [token()]);
      await fresh.exec(read('0007_solo_board.sql'));
      expect(await count()).toBe(1);
    } finally {
      await fresh.close();
    }
  }, 60_000);

  it('refuses team-sized rows even from the table owner', async () => {
    const e = await errorOf(
      db.query(
        `insert into public.runs (group_token, group_name, group_size, mode, families, duration_sec)
         values ($1::uuid, 'Team', 2, 'booth', 1, 600)`,
        [token()],
      ),
    );
    expect(e.message).toMatch(/runs_group_size_range/);
  });
});

describe('session board (0010)', () => {
  const since = (iso: string | null) =>
    asAnon(async () =>
      (await db.query<BoardRow>('select *, board_date::text as board_date from public.leaderboard_since($1::timestamptz)', [iso])).rows,
    );

  it('ranks only visible runs finished since the start time, best first', async () => {
    const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    await seed([
      { name: 'Earlier round', families: 1200, finishedAt: ago(120) },
      { name: 'Slow', families: 800, duration: 900, finishedAt: ago(20) },
      { name: 'Fast', families: 800, duration: 600, finishedAt: ago(10) },
      { name: 'Top', families: 1000, finishedAt: ago(5) },
      { name: 'Hidden', families: 1199, finishedAt: ago(5), hidden: true },
    ]);
    const rows = await since(ago(60));
    expect(rows.map((r) => r.group_name)).toEqual(['Top', 'Fast', 'Slow']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it('caps at 50 and refuses start times older than 31 days or null', async () => {
    await seed(Array.from({ length: 55 }, (_, i) => ({ name: `S${i}`, families: i })));
    expect(await since(new Date(Date.now() - 3_600_000).toISOString())).toHaveLength(50);
    expect(await since(new Date(Date.now() - 40 * 86_400_000).toISOString())).toHaveLength(0);
    expect(await since(null)).toHaveLength(0);
  });

  it('0010 is plain ASCII', () => {
    expect([...read('0010_session_board.sql')].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  });
});

describe('boards', () => {
  it('orders by families desc, then duration asc, then id', async () => {
    await anonSubmit({ name: 'Slow Nine', families: 900, duration: 900 });
    await anonSubmit({ name: 'Fast Nine', families: 900, duration: 600 });
    await anonSubmit({ name: 'Top', families: 1100, duration: 1200 });
    await anonSubmit({ name: 'Low', families: 100, duration: 480 });
    await anonSubmit({ name: 'Fast Nine Twin', families: 900, duration: 600 });
    const rows = await today();
    expect(rows.map((r) => r.group_name)).toEqual(['Top', 'Fast Nine', 'Fast Nine Twin', 'Slow Nine', 'Low']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    const lowId = rows[4]!.id;
    const rank = await asAnon(async () => (await db.query<{ rank: number }>('select * from public.run_rank($1)', [lowId])).rows);
    expect(rank[0]!.rank).toBe(5);
  });

  it('today shows only the current SGT day; all-time and date filter span days', async () => {
    await seed([{ name: 'Yesterday', families: 1200, finishedAt: new Date(Date.now() - 86_400_000).toISOString() }]);
    await anonSubmit({ name: 'Today', families: 300 });
    expect((await today()).map((r) => r.group_name)).toEqual(['Today']);
    // View all: newest first, whatever the score.
    expect((await allTime()).map((r) => r.group_name)).toEqual(['Today', 'Yesterday']);
    const yDate = (await allTime())[1]!.board_date;
    expect((await allTime(yDate)).map((r) => r.group_name)).toEqual(['Yesterday']);
  });

  it('caps today at 20 and all-time at 50', async () => {
    const old = new Date(Date.now() - 3 * 86_400_000).toISOString();
    await seed(Array.from({ length: 25 }, (_, i) => ({ name: `T${i}`, families: i })));
    await seed(Array.from({ length: 40 }, (_, i) => ({ name: `O${i}`, families: i, finishedAt: old })));
    expect(await today()).toHaveLength(20);
    expect(await allTime()).toHaveLength(50);
  });

  it('pins a run outside the top 20 with its real rank', async () => {
    await seed(Array.from({ length: 22 }, (_, i) => ({ name: `T${i}`, families: 500 + i })));
    const { id, rank_today } = await anonSubmit({ name: 'Us', families: 10 });
    expect(rank_today).toBe(23);
    const row = await asAnon(async () => (await db.query<{ rank: number; group_name: string }>('select * from public.run_rank($1)', [id])).rows[0]);
    expect(row).toMatchObject({ rank: 23, group_name: 'Us' });
  });

  it('assigns board_date by the Singapore calendar day (23:30 UTC is the next SGT day)', async () => {
    await seed([
      { name: 'Late UTC', families: 1, finishedAt: '2026-03-14T23:30:00Z' },
      { name: 'Before midnight SGT', families: 1, finishedAt: '2026-03-14T15:59:00Z' },
      { name: 'After midnight SGT', families: 1, finishedAt: '2026-03-14T16:00:00Z' },
    ]);
    const rows = await db.query<{ group_name: string; d: string }>('select group_name, board_date::text as d from public.runs order by id');
    expect(rows.rows).toEqual([
      { group_name: 'Late UTC', d: '2026-03-15' },
      { group_name: 'Before midnight SGT', d: '2026-03-14' },
      { group_name: 'After midnight SGT', d: '2026-03-15' },
    ]);
    expect((await allTime('2026-03-15')).map((r) => r.group_name)).toEqual(['Late UTC', 'After midnight SGT']); // 23:30 UTC is the later run
  });

  it('View all (0008): latest 50 first, each with its place on its own day', async () => {
    const yesterday = new Date(Date.now() - 86_400_000);
    await seed([
      { name: 'Y best', families: 1000, finishedAt: new Date(yesterday.getTime() - 60_000).toISOString() },
      { name: 'Y second', families: 400, finishedAt: yesterday.toISOString() },
      { name: 'Hidden', families: 1200, finishedAt: new Date(Date.now() - 120_000).toISOString(), hidden: true },
      { name: 'T low', families: 100, finishedAt: new Date(Date.now() - 60_000).toISOString() },
      { name: 'T high', families: 900, finishedAt: new Date(Date.now() - 90_000).toISOString() },
    ]);
    expect((await allTime()).map((r) => [r.group_name, r.rank])).toEqual([
      ['T low', 2],
      ['T high', 1],
      ['Y second', 2],
      ['Y best', 1],
    ]);
    await seed(Array.from({ length: 60 }, (_, i) => ({ name: `N${i}`, families: i, finishedAt: new Date(Date.now() - (200 + i) * 1000).toISOString() })));
    const capped = await allTime();
    expect(capped).toHaveLength(50);
    expect(capped[0]!.group_name).toBe('T low');
  });

  it('every board shows the run time (0009); the table itself stays unreadable', async () => {
    await seed([
      { name: 'Quick', families: 900, duration: 700 },
      { name: 'Slow', families: 900, duration: 900 },
    ]);
    expect((await today()).map((r) => [r.group_name, r.duration_sec])).toEqual([
      ['Quick', 700],
      ['Slow', 900],
    ]);
    expect((await allTime()).every((r) => typeof r.duration_sec === 'number')).toBe(true);
    const id = (await today())[1]!.id;
    const pinned = await asAnon(async () => (await db.query<BoardRow>('select * from public.run_rank($1)', [id])).rows[0]);
    expect(pinned).toMatchObject({ rank: 2, duration_sec: 900 });
    expect(await asAnon(() => errorOf(db.query('select duration_sec from public.runs')))).toMatchObject({ code: '42501' });
  });

  it('0009 is plain ASCII', () => {
    expect([...read('0009_board_run_time.sql')].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  });

  it('0008 is plain ASCII', () => {
    expect([...read('0008_latest_first.sql')].every((c) => c.charCodeAt(0) < 128)).toBe(true);
  });

  it('server sets finished_at; the client cannot choose the board day', async () => {
    const before = Date.now();
    await anonSubmit();
    const row = (await db.query<{ finished_at: Date }>('select finished_at from public.runs')).rows[0]!;
    expect(row.finished_at.getTime()).toBeGreaterThanOrEqual(before - 5_000);
    expect(row.finished_at.getTime()).toBeLessThanOrEqual(Date.now() + 5_000);
  });
});
