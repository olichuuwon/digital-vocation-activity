import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { c } from './content';
import s from './ai.module.css';

/**
 * The chatty AI: bot icon + speech bubble. Not a live region: what it says is spoken through the
 * shared announcer with the toast after each answer (one polite announcement, no second region),
 * and the Covered Up peek lines change too often to announce. Screen readers can still read it.
 */
export function AiBubble({ line, lead, children }: { line: string; lead?: string; children?: ReactNode }) {
  return (
    <div className={s.chat} data-testid="ai-bubble">
      <span className={s.chatBot}>
        <Icon name="bot" size={22} />
      </span>
      <div className={s.chatBubble}>
        <p className={s.chatLine} key={`${lead ?? ''}|${line}`}>
          <span className="visually-hidden">{c.chat.speaker} </span>
          {lead && (
            <span className={s.chatLead} data-testid="ai-reaction">
              {lead}{' '}
            </span>
          )}
          <span data-testid="ai-line">{line}</span>
        </p>
        {children}
      </div>
    </div>
  );
}
