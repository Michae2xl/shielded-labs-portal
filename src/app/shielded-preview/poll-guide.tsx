import type { ReactNode } from 'react';
import type { PollId } from '@/lib/shielded-preview/governance-polls';
import PollParticipation from './poll-participation';
import WalletTutorials from './wallet-tutorials';
import PollTurnout from './poll-turnout';
import MinerSentiment from './miner-sentiment';
import { PollResources } from './poll-resources';
import { CoinholderProtocolGuide } from './coinholder-protocol-guide';
import b from './governance-bento.module.css';
import s from './governance-dev-fund.module.css';

type Milestone = {
  id: string;
  state: 'done' | 'current' | 'awaited' | 'next';
  stamp: ReactNode;
  short: string;
  label: string;
  summary: string;
  source?: ReactNode;
};

type GuideProps = {
  poll: PollId;
  phase: ReactNode;
  steps: Milestone[];
  credits: ReactNode;
  resultDate?: ReactNode;
  results: ReactNode;
  proposalTitle: string;
  proposal: ReactNode;
  resources: readonly { label: string; href: string }[];
};

/** Every round supplies its own content to the NU7.1 section layout. */
export default function PollGuide({ poll, phase, steps, credits, resultDate, results, proposalTitle, proposal, resources }: GuideProps) {
  const archive = poll === 'nu7-1';
  const timelineTitle = archive ? 'dev-fund-timeline-heading' : 'round-timeline-title';
  return (
    <div className={s.lane} key={poll}>
      <PollParticipation poll={poll} />
      <WalletTutorials poll={poll} />
      <PollTurnout poll={poll} />
      <MinerSentiment poll={poll} />
      <section className={`${b.card} ${s.compact}`} id={archive ? undefined : 'round-timeline'} aria-labelledby={timelineTitle} tabIndex={-1}>
        <header className={`${b.header} ${s.centered}`}><h3 id={timelineTitle}>Published timeline</h3>{phase}</header>
        <ol className={`${s.stepper} ${s.peekable}`}>
          {steps.map(step => (
            <li key={step.id} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined} tabIndex={0} aria-describedby={step.id}>
              {step.stamp}
              <span className={s.short}>{step.short}</span>
              <div className={s.peek} id={step.id}>
                <strong>{step.label}</strong>
                <p>{step.summary}</p>
                {step.source}
              </div>
            </li>
          ))}
        </ol>
        <details className={s.attribution}><summary>Timeline credits</summary><p>{credits}</p></details>
      </section>
      <div className={s.pair}>
        <div className={s.column}>
          <section className={b.card} aria-labelledby="dev-fund-results-heading">
            <header className={b.header}><h3 id="dev-fund-results-heading">Results</h3>{resultDate}</header>
            {results}
          </section>
        </div>
        <section className={b.card} aria-labelledby="dev-fund-upgrade-heading">
          <header className={b.header}><h3 id="dev-fund-upgrade-heading">{proposalTitle}</h3></header>
          <div className={`${s.cardText} ${s.stack}`}>{proposal}</div>
        </section>
      </div>
      <PollResources links={resources}>
        <CoinholderProtocolGuide poll={poll} />
      </PollResources>
    </div>
  );
}
