import { z } from 'zod';
import type { AnnouncedBallot } from '../governance-polls';

export function inPollOrder(answers: string[], counts: number[], choices: AnnouncedBallot['choices']) {
  const indices = choices.map(choice => answers.findIndex(answer => choice.prefixes.some(prefix => answer.trim().startsWith(prefix))));
  if (answers.length !== choices.length || counts.length !== choices.length || indices.includes(-1) || new Set(indices).size !== choices.length) {
    throw new Error('Unexpected panel answers');
  }
  return indices.map(index => counts[index]);
}

/** Only report a released, complete, single-choice SIV tally. Nothing about individual ballots is returned. */
export function sivChoiceTotals(info: unknown, votes: unknown, accepted: number, choices: AnnouncedBallot['choices']) {
  const { ballot_design: [question] } = z.object({
    has_decrypted_votes: z.literal(true),
    ballot_design: z.tuple([z.object({ id: z.string().min(1), type: z.literal('choose-only-one'), options: z.array(z.object({ name: z.string() })) })]),
  }).parse(info);
  const rows = z.array(z.record(z.string(), z.unknown())).length(accepted).parse(votes);
  const names = question.options.map(option => option.name);
  const counts = names.map(() => 0);
  for (const row of rows) {
    const value = row[question.id];
    if (value == null || value === '' || value === 'BLANK') continue;
    const index = typeof value === 'string' ? names.indexOf(value) : -1;
    if (index < 0) throw new Error('Unrecognized published SIV answer');
    counts[index]++;
  }
  return inPollOrder(names, counts, choices);
}
