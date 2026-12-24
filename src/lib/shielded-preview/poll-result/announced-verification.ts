import { panelElectionId, type AnnouncedBallot, type AnnouncedElectorate } from '../governance-polls';
import { saplingBlocks, saplingMinerPoll } from '../miner-poll/poll';
import { heliosUrls } from '../poll-turnout/helios';
import { sivElectionUrl } from '../poll-turnout/siv-history';
import type { TurnoutSnapshot } from '../poll-turnout/turnout';
import { formatCount, stampLabel } from '../poll-turnout/view';
import { headerUrl, VOTE_CHAIN_HOSTS, voteSummaryUrl } from '../poll-turnout/vote-chain';
import type { AuditGroup, ResultCheck } from './view';

export function panelLinks(group: Extract<AnnouncedElectorate, { source: 'siv' | 'helios' }>) {
  if (group.source === 'siv') {
    const ballotUrl = sivElectionUrl(group.electionId);
    return { ballotUrl, turnoutUrl: ballotUrl, system: 'SIV' };
  }
  const urls = heliosUrls(group.electionUuid);
  return { ballotUrl: urls.election + '/view', turnoutUrl: urls.voterList, system: 'Helios' };
}

function countCheck(id: string, label: string, value: number | null | undefined, at: string | null | undefined, fresh: boolean): ResultCheck {
  if (!fresh || value == null || !at) return { id, label, state: 'pending', detail: 'Waiting for a current reading.' };
  return {
    id, label, state: Number.isSafeInteger(value) && value >= 0 ? 'passed' : 'failed',
    detail: `${formatCount(value)} at ${stampLabel(Date.parse(at))}.`,
  };
}

// The network's block window and confirmation state govern this tally, independently of panel deadlines.
export function finalMinerCounts(read: TurnoutSnapshot['miners'], failed: boolean) {
  const data = !failed && read?.state === 'fetched' ? read.data : null;
  if (!data?.counts || data.phase !== 'final' || data.height !== saplingMinerPoll.end || data.tallied !== saplingBlocks) return null;
  return data.counts.reduce((sum, n) => sum + n, 0) === data.withBallot ? data.counts : null;
}

function minerAudit(read: TurnoutSnapshot['miners'], failed: boolean): AuditGroup {
  const poll = saplingMinerPoll;
  const data = !failed && read?.state === 'fetched' ? read.data : null;
  const complete = data?.tallied === saplingBlocks && data.height === poll.end;
  const answers = data?.counts?.reduce((sum, count) => sum + count, 0);
  return {
    id: 'miners', name: 'Miners', system: 'Coinbase ballots · Zcash Foundation tally', fingerprint: null,
    sources: [{ label: 'Miner poll tally', href: poll.tally }, { label: 'Poll rules', href: poll.definition }],
    checks: [
      countCheck('read', 'Blocks with a ballot', data?.withBallot, data?.updatedAt, !!data),
      {
        id: 'range', label: 'Every eligible block tallied', state: complete ? 'passed' : 'pending',
        detail: `${formatCount(data?.tallied ?? null)} of ${formatCount(saplingBlocks)} blocks, from ${formatCount(poll.start)} to ${formatCount(poll.end)}.`,
      },
      {
        id: 'counted', label: 'One answer per signalling block',
        state: answers == null ? 'pending' : answers === data?.withBallot ? 'passed' : 'failed',
        detail: answers == null ? 'Compared once counting starts.' : `${formatCount(answers)} answers in ${formatCount(data?.withBallot ?? null)} blocks with a ballot.`,
      },
      {
        id: 'final', label: `Final tally after ${poll.confirmations} confirmations`,
        state: data?.phase !== 'final' ? 'pending' : complete ? 'passed' : 'failed',
        detail: complete && data?.phase === 'final' ? 'The Foundation marks this tally as final.'
          : `The final tally requires Mainnet block ${formatCount(poll.end + poll.confirmations - 1)}.`,
      },
    ],
  };
}

/** Live checks concern turnout only. A released tally has its own checks after each electorate closes. */
export function announcedAuditGroups(ballot: AnnouncedBallot, snapshot: TurnoutSnapshot | null, now: number, failed: boolean): AuditGroup[] {
  return ballot.electorates.map((group): AuditGroup => {
    if (group.source === 'miners') return minerAudit(snapshot?.miners, failed);
    const { name } = group;
    const common = { id: panelElectionId(group) ?? name, name, fingerprint: null };
    if (group.source === 'pending') {
      return {
        ...common, system: 'Source pending', sources: [],
        checks: [{ id: 'source', label: 'Public source', state: 'pending', detail: 'Waiting for the organizers to publish a source for this poll.' }],
      };
    }
    if (group.source === 'vote-chain') {
      const reading = snapshot?.coinholder;
      const casts = snapshot?.casts;
      const fresh = !failed && reading?.state === 'fetched';
      const weights = fresh && now >= Date.parse(group.closesAt) ? reading.data?.weights : null;
      const sources = [{ label: 'Vote chain', href: voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, group.round) }];
      if (casts?.data) sources.push({ label: 'Block for cast count', href: headerUrl(casts.data.height) });
      return {
        ...common, system: 'Vote chain', sources,
        checks: [
          countCheck('casts', 'Casts in chain events', casts?.data?.questions[1], casts?.observedAt, !failed && casts?.state === 'fetched'),
          countCheck('shares', 'Accepted shares in the round summary', reading?.data?.shares, reading?.observedAt, fresh),
          {
            id: 'weights', label: 'Final ZEC weights for every answer',
            state: !weights ? 'pending' : weights.length === ballot.choices.length ? 'passed' : 'failed',
            detail: weights ? `${weights.length} of ${ballot.choices.length} choices matched to the published tally.` : 'Waiting for the final vote chain tally.',
          },
        ],
      };
    }
    const { ballotUrl, turnoutUrl, system } = panelLinks(group);
    const reading = snapshot?.bodies.find(body => body.id === common.id);
    const fresh = !failed && reading?.state === 'live';
    const ballots = reading?.value;
    const counts = fresh && now >= Date.parse(ballot.closesAt) ? reading.releasedCounts : null;
    const total = counts?.reduce((sum, count) => sum + count, 0);
    const blanks = reading?.blankBallots ?? 0;
    const counted: ResultCheck = {
      id: 'counted', label: 'Published answers fit the ballot count',
      state: 'pending', detail: 'Compared when the organizers release the tally.',
    };
    if (fresh && now >= Date.parse(ballot.closesAt) && reading.tallyMismatch) {
      counted.state = 'failed';
      counted.detail = 'Published answers do not match turnout under this ballot’s rules. Results withheld.';
    } else if (counts && total != null && ballots != null) {
      const fits = group.source === 'helios' ? total + blanks === ballots : total <= ballots;
      counted.state = counts.length === ballot.choices.length && fits ? 'passed' : 'failed';
      counted.detail = `${total} ${total === 1 ? 'answer' : 'answers'} across ${ballots} ${ballots === 1 ? 'ballot' : 'ballots'}.`;
      if (blanks > 0) counted.detail += ` ${blanks} blank. Percentages use only nonblank responses.`;
    }
    const turnout = countCheck('turnout', 'Ballots counted', ballots, reading?.observedAt, fresh);
    if (fresh && ballots != null && reading.eligible != null && ballots > reading.eligible) {
      turnout.state = 'failed';
      turnout.detail = `${ballots} ballots exceed the ${reading.eligible} eligible voters.`;
    }
    return {
      ...common, system: group.source === 'siv' ? 'SIV · Zcash Foundation' : system,
      sources: [
        { label: system + ' election', href: ballotUrl },
        ...(turnoutUrl !== ballotUrl ? [{ label: 'Voter list', href: turnoutUrl }] : []),
      ],
      checks: [turnout, counted],
    };
  });
}
