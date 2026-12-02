import { useEffect, useRef } from 'react';

/**
 * Between stages: solo play goes straight on to the next stage's briefing. Kept as a step (not
 * inlined) because a run saved at this point resumes here and must still move on.
 */
export function HandOff({ onReady }: { onReady: () => void }) {
  // Once only, even when React runs effects twice (StrictMode): onReady moves the run on a stage.
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    onReady();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
