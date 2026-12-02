import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { attentionGaps, roomAttention, roomDebate, roomDocs, roomTimeline } from '@/lib/shielded-preview/crosslink/room';
import CrosslinkRoom from './crosslink-room';

const html = renderToStaticMarkup(createElement(CrosslinkRoom, { release: 'v19', today: '2026-12-02' }));

describe('Crosslink room screen', () => {
  it('draws the four status tiles, the release among them', () => {
    for (const label of ['Current release', 'Next milestone', 'Design questions blocking engineers', 'Feature net']) expect(html).toContain(label);
    expect(html).toContain('<strong>v19</strong>');
    expect(html).toContain('Reading the feature net…');
  });

  it('keeps the blocks without a source on the screen, empty and explained', () => {
    for (const gap of attentionGaps) expect(html).toContain(gap.missing);
    expect(html).toContain('No upcoming milestone on record');
    expect(html).toContain('No planned communication on record');
    expect(html.match(/No source yet/g)!.length).toBeGreaterThanOrEqual(12);
  });

  it('shows both tracks for every quarter on record', () => {
    for (const period of roomTimeline().periods) expect(html).toContain(period.label);
    expect(html).toContain(`Earlier quarters (${roomTimeline().periods.length - 2})`);
    expect(html).toContain('data-track="Technical"');
    expect(html).toContain('data-track="Communications"');
  });

  it('lists what is waiting, the debate and the documents from their records', () => {
    for (const row of roomAttention('2026-12-02', 'v19')) expect(html).toContain(row.text);
    expect(html).toContain(`${roomDebate().total} arguments mapped`);
    expect(html.match(/Owner not recorded/g)).toHaveLength(roomDocs().length);
  });

  it('links to the project page and names the explorer on its own', () => {
    expect(html).toContain('href="/?view=projects&amp;project=crosslink"');
    expect(html).toContain('href="https://crosslinkscan.org"');
    expect(html.toLowerCase()).not.toContain('shielded labs explorer');
  });
});
