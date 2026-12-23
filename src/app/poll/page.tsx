import { cache } from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { governanceMetadata } from '@/app/governance/governance-metadata';
import { THEME_SCRIPT } from '@/app/governance/theme';
import { POLLS, pollId } from '@/lib/shielded-preview/governance-polls';
import PollSite from './poll-site';

export const dynamic = 'force-dynamic';
// Use one request-time reading for the server HTML and the first client render.
const requestTime = cache(Date.now);
type Props = { searchParams: Promise<{ poll?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const selected = pollId((await searchParams).poll);
  const base = governanceMetadata({ section: 'voting', lane: 'dev-fund' }, await headers());
  const title = selected ? POLLS[selected].title + ' | Zcash Governance' : 'Zcash Governance';
  const description = selected ? POLLS[selected].description : 'Zcash governance polls, panel participation and published results.';
  return {
    ...base,
    title,
    description,
    openGraph: { ...base.openGraph, title, description },
    twitter: { ...base.twitter, title, description },
    icons: { icon: '/logos/shielded-labs.png' },
  };
}

export default async function PollPage({ searchParams }: Props) {
  if (process.env.SHIELDED_LABS_PREVIEW !== '1') notFound();
  const selected = pollId((await searchParams).poll);
  return <>
    <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}/>
    <PollSite selected={selected} initialNow={requestTime()}/>
  </>;
}
