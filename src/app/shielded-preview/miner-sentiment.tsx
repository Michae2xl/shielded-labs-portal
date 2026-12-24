'use client';

import { useEffect, useRef, useState } from 'react';
import { POLLS, type PollId } from '@/lib/shielded-preview/governance-polls';
import {
  eligibleBlocks, minerPoll, saplingBlocks, saplingMinerPoll, type MinerReading, type SaplingMinerReading,
} from '@/lib/shielded-preview/miner-poll/poll';
import { NU7_1_TURNOUT } from '@/lib/shielded-preview/poll-turnout/turnout';
import { formatCount, stampLabel } from '@/lib/shielded-preview/poll-turnout/view';
import { leavingLink } from '@/lib/shielded-preview/editorial/library';
import { OutArrow } from './governance-link';
import { usePollTurnout } from './poll-turnout';
import fund from './governance-dev-fund.module.css';
import panel from './poll-turnout.module.css';
import s from './miner-sentiment.module.css';

const phaseLabel = { upcoming: 'Not started', counting: 'Provisional tally', confirming: 'Awaiting final tally', final: 'Final tally' };
const saplingBallot = POLLS['sapling-pause'].ballot;
const percent = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
type MinerPoll = typeof minerPoll | typeof saplingMinerPoll;

function SaplingBallots() {
  const { end, confirmations } = saplingMinerPoll;
  return <>
    <p>Include one tag in the coinbase data of each eligible block. Keep the trailing slash. Anyone can see which ballot a block carries.</p>
    <ul className={s.ballots}>
      {saplingBallot.choices.map(({ label }, index) => (
        <li key={label}><code>zpoll:sapling-pause:{index + 1}/</code> {label}</li>
      ))}
    </ul>
    <p>The tally becomes final when block {formatCount(end)} has {confirmations} confirmations, at block {formatCount(end + confirmations - 1)}.</p>
  </>;
}

function VerificationCommand({ source }: { source: MinerPoll }) {
  const command = useRef<HTMLElement>(null);
  const [copyStatus, setCopyStatus] = useState('');
  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(source.command);
      setCopyStatus('Command copied.');
    } catch {
      const selection = window.getSelection();
      if (command.current && selection) {
        selection.selectAllChildren(command.current);
        setCopyStatus('Command selected. Use your device’s copy action.');
      } else {
        setCopyStatus('Select the command to copy it.');
      }
    }
  }
  return <>
    {source === saplingMinerPoll && <SaplingBallots/>}
    <p>From block {formatCount(source.start)}, run Zebra’s <code>miner-poll</code> against a synced mainnet <code>zebrad</code> node{source === saplingMinerPoll && ' (version 8.0.0 or later)'} with RPC enabled.</p>
    <div className={s.command}>
      <pre><code ref={command}>{source.command}</code></pre>
      <button className={fund.resourceButton} type="button" onClick={copyCommand}>Copy command</button>
    </div>
    <span role="status" className={s.copyStatus}>{copyStatus}</span>
    <p>Compare <code>blocks_with_ballot</code> with the official tally at the same <code>tallied_through_height</code>.</p>
  </>;
}

function StatusNote({ reading, source }: { reading: MinerReading | SaplingMinerReading; source: MinerPoll }) {
  switch (reading.phase) {
    case 'upcoming': {
      if (reading.height === null) return <>Opens at block {formatCount(source.start)}.</>;
      const remaining = source.start - reading.height;
      return <>Opens in {formatCount(remaining)} {remaining === 1 ? 'block' : 'blocks'} (block {formatCount(source.start)})</>;
    }
    case 'counting': return <>Last eligible block {formatCount(source.end)}.</>;
    case 'confirming': return <>{source.confirmations} confirmations required.</>;
    case 'final': return <>Through block {formatCount(source.end)}.</>;
  }
}

type MinerCardProps =
  | { poll?: 'nu7-1'; reading: MinerReading | null; failed?: boolean }
  | { poll: 'sapling-pause'; reading: SaplingMinerReading | null; failed?: boolean };

function MinerResults({ poll, reading }: MinerCardProps) {
  const sapling = poll === 'sapling-pause';
  const labels = sapling ? saplingBallot.choices.map(choice => choice.label) : ['Support', 'Oppose', 'Abstain'];
  const rows = sapling
    ? reading?.counts && [{ question: saplingBallot.question, counts: reading.counts }]
    : reading?.questions?.map(q => ({
        question: `Q${q.id} · ${NU7_1_TURNOUT.questions[q.id - 1].label}`,
        counts: [q.support, q.oppose, q.abstain],
      }));
  if (!sapling && !rows) return null;
  return <details className={s.details}>
    <summary>Results by question</summary>
    {reading && rows ? <div className={s.tableBox} tabIndex={0} role="region" aria-label="Miner results by question">
      <table>
        <caption>{sapling
          ? 'Each block counts once. “No answer” means the block carried no valid ballot.'
          : 'Blocks tallied for each question. “No answer” includes blocks without a ballot and ballots that skipped that question.'}</caption>
        <thead><tr><th scope="col">Question</th>{labels.map(label => <th key={label} scope="col">{label}</th>)}<th scope="col">No answer</th></tr></thead>
        <tbody>{rows.map(({ question, counts }) => <tr key={question}>
          <th scope="row">{question}</th>
          {counts.map((count, index) => <td key={labels[index]}>{formatCount(count)}</td>)}
          <td>{formatCount(reading.tallied - counts.reduce((sum, count) => sum + count, 0))}</td>
        </tr>)}</tbody>
      </table>
    </div> : <div className={s.verify}><p>{saplingBallot.question} {reading?.phase === 'upcoming'
      ? 'Results will appear once voting opens.'
      : 'Counts by choice are not yet available.'}</p></div>}
  </details>;
}

export function MinerCard(props: MinerCardProps) {
  const { poll = 'nu7-1', reading, failed = false } = props;
  const sapling = poll === 'sapling-pause';
  const source = sapling ? saplingMinerPoll : minerPoll;
  const eligible = sapling ? saplingBlocks : eligibleBlocks;
  const heading = sapling ? 'round-miners-title' : 'miner-heading';
  const links = [
    ['Official tally', source.tally],
    ['Poll rules', source.definition],
    [sapling ? 'Ballot builder' : 'Ballot builder source', source.builder],
    ['Foundation announcement', source.announcement],
  ];
  return <section id={sapling ? 'round-miners' : 'miner-sentiment'} className={panel.panel} aria-labelledby={heading} tabIndex={-1}>
    <header className={panel.head}>
      <div><h3 id={heading}>Miner sentiment</h3>
        <p className={panel.sub}>{sapling
          ? <>Miners and pools can signal when to pause Sapling withdrawals with one public ballot per mainnet block from {formatCount(source.start)} to {formatCount(source.end)}, inclusive.</>
          : 'Miners and pools can submit one ballot per block on the five NU7.1 questions.'}</p>
      </div>
    </header>
    {(reading || sapling) && <dl className={s.metrics} aria-label={sapling ? `${POLLS[poll].title} miner summary` : 'NU7.1 miner poll summary'}>
      <div><dt>Status</dt><dd>{reading ? phaseLabel[reading.phase] : failed ? 'Unavailable' : 'Loading…'}</dd>
        {reading && <dd className={s.note}><StatusNote reading={reading} source={source}/></dd>}</div>
      <div><dt>Blocks tallied</dt><dd>{formatCount(reading?.tallied ?? null)}</dd>
        <dd className={s.note}>of {formatCount(eligible)} eligible blocks{reading && (sapling || reading.tallied > 0) && ` (${percent.format(reading.tallied / eligible)})`}</dd></div>
      <div><dt>Blocks with a ballot</dt><dd>{formatCount(reading?.withBallot ?? null)}</dd>
        {reading && reading.tallied > 0 && <dd className={s.note}>{percent.format(reading.withBallot / reading.tallied)} of tallied blocks</dd>}</div>
    </dl>}
    {reading ? <p className={s.stamp}>
      Updated <time dateTime={reading.updatedAt}>{stampLabel(Date.parse(reading.updatedAt))}</time>
      {reading.height !== null && <> · {sapling ? 'Tallied through block' : 'Mainnet block'} {formatCount(reading.height)}</>}
    </p> : <p className={s.notice} role="status">{failed ? 'The official tally is unavailable.' : 'Loading the official tally…'}</p>}
    {failed && reading && <p className={s.notice} role="status">Refresh unavailable. Showing the last reading received.</p>}
    <MinerResults {...props}/>
    <details className={s.details}>
      <summary>Verify the tally</summary>
      <div className={s.verify}><VerificationCommand source={source}/></div>
    </details>
    <nav className={s.links} aria-label="Miner poll resources">
      {links.map(([label, href]) => (
        <a key={href} className={fund.resourceButton} href={href} {...leavingLink(href)}>{label}<OutArrow/></a>
      ))}
    </nav>
  </section>;
}

function Nu71MinerTally() {
  const [reading, setReading] = useState<MinerReading | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let final = false;
      try {
        const response = await fetch('/api/shielded-preview/miner-poll', { signal: controller.signal });
        if (!response.ok) throw new Error('Miner tally unavailable');
        const next: MinerReading = await response.json();
        if (controller.signal.aborted) return;
        setReading(next);
        setFailed(false);
        final = next.phase === 'final';
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!final && !controller.signal.aborted) timer = setTimeout(refresh, 60_000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  return <MinerCard reading={reading} failed={failed}/>;
}

function SaplingMinerTally() {
  const { snapshot, failed } = usePollTurnout('sapling-pause');
  const miners = snapshot?.miners;
  const reading = miners?.state === 'unavailable' ? null : miners?.data ?? null;
  const unavailable = snapshot !== null && (!reading || miners?.state === 'stale');
  return <MinerCard poll="sapling-pause" reading={reading} failed={failed || unavailable}/>;
}

export default function MinerSentiment({ poll = 'nu7-1' }: { poll?: PollId }) {
  return poll === 'nu7-1' ? <Nu71MinerTally/> : <SaplingMinerTally/>;
}
