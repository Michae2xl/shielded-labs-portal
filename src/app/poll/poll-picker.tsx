'use client';

import { POLLS, pollId, type PollId } from '@/lib/shielded-preview/governance-polls';
import s from './poll-site.module.css';

export default function PollPicker({ poll }: { poll: PollId }) {
  function change(value: string) {
    const next = pollId(value);
    if (!next || next === poll) return;
    // Both views use the same route. Change the address in place
    // so a cached route cannot append its old fragment to the results anchor.
    const url = new URL(window.location.href);
    url.searchParams.set('poll', next);
    url.hash = 'poll-results';
    window.history.pushState(null, '', url.pathname + url.search + url.hash);
    window.dispatchEvent(new Event('shielded:navigate'));
  }

  return (
    <label className={s.pollFilter}>
      Poll
      <span className={s.picker}>
        <select value={poll} onChange={event => change(event.target.value)}>
          {Object.entries(POLLS).map(([id, entry]) => <option key={id} value={id}>{entry.title}</option>)}
        </select>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </span>
    </label>
  );
}
