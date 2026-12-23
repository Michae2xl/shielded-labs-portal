import type { ReactNode } from 'react';
import { OutArrow } from '@/app/shielded-preview/governance-link';
import s from './poll-site.module.css';

export default function ExternalLink({ children, ...props }: { href: string; children: ReactNode; 'aria-label'?: string }) {
  return <a {...props} className={s.externalLink} target="_blank" rel="noopener noreferrer">{children}<OutArrow /></a>;
}
