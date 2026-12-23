export type AnnouncedBallot = {
  question: string;
  windowFor: string;
  opensOn: string;
  closesAt: string;
  announcement: string;
  proposal: string;
  choices: readonly { label: string; detail: string }[];
  electorates: readonly {
    name: string;
    unit: 'ZEC' | 'ballots' | 'signalling blocks';
    source: 'announcement' | 'pending';
  }[];
};

const SAPLING = {
  question: 'When should Sapling withdrawals pause?',
  windowFor: 'ZCAP and coinholders',
  opensOn: '2026-12-23',
  closesAt: '2027-01-05T23:59:00Z',
  announcement: 'https://forum.zcashcommunity.com/t/the-sapling-pause-poll-where-we-are-what-is-at-stake-and-what-each-choice-stands-for/60477',
  proposal: 'https://forum.zcashcommunity.com/t/proposal-to-disable-sapling-withdrawals-on-jan-12th-until-quantum-recovery-goes-live/60414',
  choices: [
    { label: '12 Jan pause', detail: 'Pause withdrawals on 12 January until the recovery system is available.' },
    { label: 'Risk-triggered pause', detail: 'Set no date. Pause only if there is evidence of an imminent threat.' },
    { label: 'Defer policy', detail: 'Leave the decision on when to pause for a later discussion.' },
  ],
  // Only the ZCAP and coinholder poll windows are confirmed in the Foundation announcement.
  electorates: [
    { name: 'Coinholders', unit: 'ZEC', source: 'announcement' },
    { name: 'ZCAP', unit: 'ballots', source: 'announcement' },
    { name: 'Zcash Brasil', unit: 'ballots', source: 'pending' },
    { name: 'ZecHub', unit: 'ballots', source: 'pending' },
    { name: 'Zcash Engineering Caucus', unit: 'ballots', source: 'pending' },
    { name: 'Zcash Español', unit: 'ballots', source: 'pending' },
    { name: 'Miners', unit: 'signalling blocks', source: 'pending' },
  ],
} satisfies AnnouncedBallot;

export const POLLS = {
  'sapling-pause': {
    title: 'Sapling pause poll',
    ballot: SAPLING,
    description: 'Should Zcash schedule a temporary pause on Sapling withdrawals for 12 January 2027, act only if a threat becomes imminent, or defer the decision?',
  },
  'nu7-1': {
    title: 'NU7.1 poll',
    ballot: null, // This round has its own turnout and verification provider.
    description: 'Coinholders, ZCAP members and community panels vote on five questions about Zcash grant funding and target block time. Miners can signal on the same questions in the blocks they mine.',
  },
} as const;

export type PollId = keyof typeof POLLS;
export const CURRENT_POLL: PollId = 'sapling-pause';
export function pollId(value: unknown): PollId | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  if (typeof first === 'string' && Object.hasOwn(POLLS, first)) return first as PollId;
}

const NU71_SECTIONS = ['#poll-', '#coinholder-', '#how-to-take-part', '#take-part-', '#wallet-', '#panel-', '#miner-', '#dev-fund-'];

/** Links shared before the selector existed still open the NU7.1 section they named. */
export function selectedPoll(explicit: PollId | undefined, hash: string): PollId {
  if (explicit) return explicit;
  return NU71_SECTIONS.some(section => hash.startsWith(section)) ? 'nu7-1' : CURRENT_POLL;
}

export type BallotPhase = 'upcoming' | 'open' | 'closed';
export function ballotPhase(ballot: AnnouncedBallot, now: number): BallotPhase {
  if (now < Date.parse(ballot.opensOn)) return 'upcoming';
  return now < Date.parse(ballot.closesAt) ? 'open' : 'closed';
}
