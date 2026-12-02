import { useState, type FormEvent } from 'react';
import { copy } from '../../content';
import { checkNickname, generateNames, MAX_NICKNAME, tidy, type TextProblem } from '../../net/moderation';
import { useScreenHeading } from '../screenFocus';
import ui from '../ui.module.css';
import s from './Nickname.module.css';
import { Icon } from '../../components/Icon';

const t = copy.nickname;
const problemText: Record<TextProblem, string> = { empty: t.empty, tooLong: t.tooLong, digits: t.digits, blocked: t.blocked };

/** Before a run (§3.5.5): the nickname that goes on the leaderboard. Never a real name. */
export function Nickname({ initial, onStart, onBack }: { initial: string; onStart: (nickname: string) => void; onBack: () => void }) {
  const headingRef = useScreenHeading<HTMLHeadingElement>(t.heading);
  const [nick, setNick] = useState(initial);
  const [tried, setTried] = useState(false);
  const problem = checkNickname(nick);
  const showProblem = tried && problem;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem) {
      document.querySelector<HTMLInputElement>('#nickname')?.focus();
      return;
    }
    onStart(tidy(nick));
  };

  return (
    <main className={ui.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {t.heading}
      </h1>
      <form className={s.form} onSubmit={submit} noValidate>
        <div className={s.field}>
          <label className={s.label} htmlFor="nickname">
            {t.label}
          </label>
          <input
            id="nickname"
            className={s.input}
            value={nick}
            maxLength={MAX_NICKNAME}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            aria-invalid={showProblem ? true : undefined}
            aria-describedby="nickname-hint nickname-error"
            onChange={(e) => setNick(e.target.value)}
          />
          <p id="nickname-hint" className={s.hint}>
            {t.hint}
          </p>
          <p id="nickname-error" className={s.error} role={showProblem ? 'alert' : undefined}>
            {showProblem ? problemText[problem] : ''}
          </p>
          <div className={s.row}>
            <button
              type="button"
              className={ui.btn}
              onClick={() => {
                setNick(generateNames(1)[0] ?? '');
                setTried(false);
              }}
            >
              <Icon name="shuffle" />
              {t.suggest}
            </button>
          </div>
        </div>
        <div className={ui.actions}>
          <button type="submit" className={`${ui.btn} ${ui.primary}`}>
            {t.start}
          </button>
          <button type="button" className={ui.btn} onClick={onBack}>
            <Icon name="back" />
            {t.back}
          </button>
        </div>
      </form>
    </main>
  );
}
