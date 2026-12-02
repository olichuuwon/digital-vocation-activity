import { newRun } from '../state/store';
import { rejectReason, runPayload } from './soloSubmit';

const TOKEN = '1b4e28ba-2fa1-4d3b-a3f5-ef19b5a7633b';
const finished = (extra = {}) => ({
  ...newRun(1_000_000),
  nickname: 'Swift Kingfisher',
  token: TOKEN,
  finishedAt: 1_000_000 + 900_400,
  ...extra,
});

describe('runPayload (which runs go on the board)', () => {
  it('sends the nickname, score and run time', () => {
    const run = finished();
    run.scores.finale.familiesReached = 1050.4;
    expect(runPayload(run, false)).toEqual({ token: TOKEN, nickname: 'Swift Kingfisher', families: 1050, durationSec: 900 });
  });

  it('ranks nothing without a nickname, a token or a finish', () => {
    expect(runPayload(finished({ nickname: undefined }), false)).toBeNull();
    expect(runPayload(finished({ token: undefined }), false)).toBeNull();
    expect(runPayload(finished({ finishedAt: undefined }), false)).toBeNull();
  });

  it('never ranks a debug run, unless the build allows it (e2e)', () => {
    expect(runPayload(finished({ debug: true }), false)).toBeNull();
    expect(runPayload(finished({ debug: true }), true)).not.toBeNull();
  });
});

describe('rejectReason (debrief: why a run was not recorded)', () => {
  it('maps the server exception names', () => {
    expect(rejectReason('invalid_duration')).toBe('tooQuick');
    expect(rejectReason('invalid_group_name')).toBe('name');
    expect(rejectReason('invalid_families')).toBe('other');
  });
});
