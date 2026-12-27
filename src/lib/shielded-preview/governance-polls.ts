import { SIV_POLLS } from './poll-turnout/siv-history';

type PanelSource =
  | { source: 'pending' }
  | { source: 'miners' }
  | { source: 'siv'; electionId: string; logo: string }
  | { source: 'vote-chain'; round: string; closesAt: string }
  | { source: 'helios'; electionUuid: string; opensAt: string; logo: string };

export type AnnouncedElectorate = PanelSource & {
  name: string;
  unit: 'ZEC' | 'ballots' | 'signalling blocks';
};

export function panelElectionId(group: AnnouncedElectorate) {
  if (group.source === 'siv') return group.electionId;
  if (group.source === 'helios') return group.electionUuid;
}

export type AnnouncedBallot = {
  question: string;
  opensOn: string;
  closesAt: string;
  announcement: string;
  proposal: string;
  choices: readonly { label: string; chainLabel: string; detail: string; prefixes: readonly string[] }[];
  electorates: readonly AnnouncedElectorate[];
};

export const SAPLING_COINHOLDERS = {
  round: '58b1da994f3d3cf5f45db33e289aac9692191340408eddb15c6dc6710275c104',
  closesAt: '2027-01-05T18:00:00Z',
} as const;

// Helios enabled voting when the ballot was frozen, after the scheduled start.
export const SAPLING_ESPANOL = {
  name: 'Zcash Español', unit: 'ballots', source: 'helios', logo: '/community-logos/zcash-en-espanol.png',
  electionUuid: 'ea2e52d5-6ef2-4fba-bb72-57c2f1ac1dce', opensAt: '2026-12-27T11:04:24.293Z',
} satisfies AnnouncedElectorate;

const SAPLING = {
  question: 'When should Sapling withdrawals pause?',
  opensOn: '2026-12-23',
  closesAt: SIV_POLLS['sapling-pause'].closesAt,
  announcement: 'https://forum.zcashcommunity.com/t/the-sapling-pause-poll-where-we-are-what-is-at-stake-and-what-each-choice-stands-for/60477',
  proposal: 'https://forum.zcashcommunity.com/t/proposal-to-disable-sapling-withdrawals-on-jan-12th-until-quantum-recovery-goes-live/60414',
  choices: [
    { label: '12 Jan pause', chainLabel: 'Support', prefixes: ['Support: Schedule the pause', 'Apoio: agendar a pausa', 'A favor: Programar la pausa para el 12 de enero.'], detail: 'Pause withdrawals on 12 January until the recovery system is available.' },
    { label: 'Risk-triggered pause', chainLabel: 'No fixed date', prefixes: ['No fixed date.', 'Sem data fixa.', 'Sin fecha fija: Pausar Sapling únicamente si existe un riesgo demostrable'], detail: 'Set no date. Pause only if there is evidence of an imminent threat, possibly with little or no warning.' },
    { label: 'Defer policy', chainLabel: 'Do not set any policy', prefixes: ['Do not set any policy.', 'Não definir nenhuma política.', 'No establecer ninguna política: Aplazar la decisión'], detail: 'Leave the decision on when to pause for a later discussion.' },
  ],
  electorates: [
    { name: 'Coinholders', unit: 'ZEC', source: 'vote-chain', ...SAPLING_COINHOLDERS },
    { name: 'ZCAP', unit: 'ballots', source: 'siv', electionId: SIV_POLLS['sapling-pause'].electionId, logo: '/community-logos/zcash-foundation.png' },
    { name: 'Zcash Brasil', unit: 'ballots', source: 'helios', logo: '/community-logos/zcash-brazil.png', electionUuid: '2606a848-f5a1-4282-8676-0615a9f4636e', opensAt: '2026-12-23T20:06:45.947Z' },
    { name: 'ZecHub', unit: 'ballots', source: 'helios', logo: '/community-logos/zechub.png', electionUuid: 'bada510d-c495-4df6-88f1-c9b1ce8a131d', opensAt: '2026-12-23T20:01:46.231Z' },
    { name: 'Zcash Engineering Caucus', unit: 'ballots', source: 'helios', logo: '/community-logos/engineering-caucus.png', electionUuid: '78f17a76-896b-4ec2-8a9f-6bb0235d1498', opensAt: '2026-12-23T18:12:24.789Z' },
    SAPLING_ESPANOL,
    { name: 'Miners', unit: 'signalling blocks', source: 'miners' },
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
export function ballotPhase(ballot: Pick<AnnouncedBallot, 'opensOn' | 'closesAt'>, now: number): BallotPhase {
  if (now < Date.parse(ballot.opensOn)) return 'upcoming';
  return now < Date.parse(ballot.closesAt) ? 'open' : 'closed';
}
