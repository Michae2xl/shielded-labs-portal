import { POLLS, SAPLING_COINHOLDERS, SAPLING_ESPANOL, ballotPhase } from '@/lib/shielded-preview/governance-polls';
import { saplingMinerPoll } from '@/lib/shielded-preview/miner-poll/poll';
import { heliosUrls } from '@/lib/shielded-preview/poll-turnout/helios';
import { formatCount } from '@/lib/shielded-preview/poll-turnout/view';
import { voteSummaryUrl, VOTE_CHAIN_HOSTS } from '@/lib/shielded-preview/poll-turnout/vote-chain';
import { OutArrow } from '@/app/shielded-preview/governance-link';
import PollGuide from '@/app/shielded-preview/poll-guide';
import d from '@/app/shielded-preview/governance-dev-fund.module.css';
import participation from '@/app/shielded-preview/governance-participation.module.css';
import ExternalLink from './external-link';

const ballot = POLLS['sapling-pause'].ballot;
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const milestones = [
  { at: '2026-12-22', label: 'Joint proposal published', detail: 'The co-authors proposed a temporary pause on Sapling withdrawals.', href: ballot.proposal },
  { at: ballot.opensOn, label: 'Voting opens', detail: 'ZCAP and coinholders are asked the same question.', href: ballot.announcement },
  { at: '2026-12-24', label: 'Miner poll announced', detail: `Miners signal in blocks ${formatCount(saplingMinerPoll.start)} through ${formatCount(saplingMinerPoll.end)}, inclusive. Block heights determine when voting opens and closes.`, href: saplingMinerPoll.announcement },
  { at: SAPLING_ESPANOL.opensAt, label: 'Zcash Español voting opens', detail: 'Members of the Spanish-speaking panel select one answer on Helios.', href: heliosUrls(SAPLING_ESPANOL.electionUuid).election + '/view' },
  { at: SAPLING_COINHOLDERS.closesAt, label: 'Coinholder voting closes', detail: 'The voting deadline recorded on the coinholder vote chain.', href: voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, SAPLING_COINHOLDERS.round) },
  { at: ballot.closesAt, label: 'ZCAP and Helios panels close', detail: 'The Foundation will share the ZCAP results after voting closes.', href: ballot.announcement },
  { at: '2027-01-12', label: 'Proposed pause', detail: 'The date in the proposal is subject to community agreement and miner adoption.', href: ballot.proposal, proposed: true },
];

const coinholderSource = voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, SAPLING_COINHOLDERS.round);
const resources = [
  { label: 'Zcash Forum', href: ballot.announcement },
  { label: 'Joint proposal', href: ballot.proposal },
  { label: 'Coinholder vote chain', href: coinholderSource },
  { label: 'Miner poll', href: saplingMinerPoll.announcement },
];

export default function SaplingGuide({ now }: { now: number }) {
  const current = milestones.findLastIndex(step => !step.proposed && Date.parse(step.at) <= now);
  const polling = ballotPhase(ballot, now);
  return (
    <PollGuide
      poll="sapling-pause"
      phase={<span className={participation.phase} data-open={polling === 'open'}>{{ upcoming: 'Upcoming vote', open: 'Polling open', closed: 'Voting closed' }[polling]}</span>}
      steps={milestones.map((step, index) => ({
        id: `round-step-${index}`,
        state: index === current ? 'current' : index < current ? 'done' : 'next',
        stamp: <time className={d.stamp} dateTime={step.at}>{date.format(Date.parse(step.at))}
          {step.at.includes('T') && <small>{time.format(Date.parse(step.at))} UTC</small>}
        </time>,
        short: step.label,
        label: step.label,
        summary: step.detail,
        source: <a className={d.link} href={step.href} target="_blank" rel="noopener noreferrer">Source <OutArrow /></a>,
      }))}
      credits={<><ExternalLink href={ballot.announcement}>Zcash Foundation announcement</ExternalLink> · <ExternalLink href={ballot.proposal}>Joint proposal</ExternalLink></>}
      results={<p className={`${d.text} ${d.cardText}`}>The Zcash Foundation will publish the ZCAP results after voting closes. Each panel reports its own tally. The vote chain publishes the ZEC weight behind each coinholder choice. Miner ballots are public as blocks are mined. The tally becomes final after {saplingMinerPoll.confirmations} confirmations of the last eligible block.</p>}
      proposalTitle="Sapling withdrawals"
      proposal={<>
        <p className={d.text}>The proposal would pause Sapling withdrawals on 12 January 2027 until the recovery system is available.</p>
        <p className={d.text}>The poll asks whether to schedule the pause, act only if a threat becomes imminent, or defer the decision. A pause would require miners to adopt the soft fork.</p>
      </>}
      resources={resources}
    />
  );
}
