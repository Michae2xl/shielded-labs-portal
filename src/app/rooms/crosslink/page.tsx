import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { THEME_SCRIPT } from '@/app/governance/theme';
import { initialPortalData } from '@/lib/shielded-preview/provider';
import CrosslinkRoom from '../crosslink-room';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Crosslink room · Shielded Labs', robots: { index: false, follow: false } };

/** The Crosslink room: one working screen for the project, drawn only from records the portal already publishes. */
export default function CrosslinkRoomPage() {
  if (process.env.SHIELDED_LABS_PREVIEW !== '1') notFound();
  return <>
    <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}/>
    <CrosslinkRoom release={initialPortalData().crosslinkRelease?.tag} today={new Date().toISOString().slice(0, 10)}/>
  </>;
}
