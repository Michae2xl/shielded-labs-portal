import type { ReactNode } from 'react';
import { leavingLink } from '@/lib/shielded-preview/editorial/library';
import { Arrow, OutArrow } from './governance-link';
import s from './governance-dev-fund.module.css';

export function PollResources({ links, children }: { links: readonly { label: string; href: string }[]; children?: ReactNode }) {
  return <section className={s.resources} aria-labelledby="poll-resources-heading">
    <h3 id="poll-resources-heading">Resources</h3>
    <div className={s.resourceLinks}>
      {links.map(({ label, href }) => {
        const outgoing = leavingLink(href);
        return <a key={href} className={s.resourceButton} href={href} {...outgoing}>
          {label}{outgoing.target ? <OutArrow /> : <Arrow />}
        </a>;
      })}
    </div>
    {children}
  </section>;
}
