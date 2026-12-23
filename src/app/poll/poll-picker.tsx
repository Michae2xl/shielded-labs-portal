'use client';

import { useOptimistic, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { POLLS, pollId, type PollId } from '@/lib/shielded-preview/governance-polls';
import s from './poll-site.module.css';

export default function PollPicker({ poll }: { poll: PollId }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selection, select] = useOptimistic(poll);

  function change(value: string) {
    const next = pollId(value);
    if (!next || next === selection) return;
    startTransition(() => {
      select(next);
      router.push(`?poll=${next}#poll-results`, { scroll: false });
    });
  }

  return (
    <label className={s.pollFilter}>
      Poll
      <span className={s.picker}>
        <select value={selection} onChange={event => change(event.target.value)} aria-busy={pending}>
          {Object.entries(POLLS).map(([id, entry]) => <option key={id} value={id}>{entry.title}</option>)}
        </select>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </span>
    </label>
  );
}
