import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { instructionsTag, releaseTag } from '../crosslink-guide/history';
import { crosslinkRoadmap } from './roadmap';
import { crosslinkShared } from './shared';

const file = path.join(process.cwd(), 'src/lib/shielded-preview/crosslink/shared.json');
const shared = crosslinkShared();

describe('Crosslink data shared with other sites', () => {
  it('matches the file other sites pin; `npm run export:crosslink` rewrites it', () => {
    const built = `${JSON.stringify(shared, null, 2)}\n`;
    if (process.env.UPDATE_CROSSLINK_SHARED) writeFileSync(file, built, 'utf-8');
    expect(readFileSync(file, 'utf-8')).toBe(built);
  });

  it('carries the roadmap as the portal shows it', () => {
    expect(shared.schema).toBe(1);
    expect(shared.roadmap.source).toBe(crosslinkRoadmap.source);
    expect(shared.roadmap.window).toBe('Q2 2026 - Q2 2027');
    expect(shared.roadmap.milestones).toHaveLength(5);
    expect(shared.roadmap.milestones[0]).toEqual({ step: 'Milestone 1', date: '2025-03-21', title: 'Placeholders and Processes', name: 'Foundation in place', detail: 'Code structure and minimal functionality are in place, with no consensus changes.' });
  });

  it('lists every question of the official FAQ once, under its topic', () => {
    const questions = shared.faq.topics.flatMap(topic => topic.questions);
    expect(questions).toHaveLength(23);
    expect(new Set(questions.map(question => question.id)).size).toBe(23);
    for (const question of questions) expect(question.question.trim().endsWith('?')).toBe(true);
    expect(shared.faq.source).toBe('https://shieldedlabs.net/crosslink-faq/');
    expect(shared.faq.topics.map(topic => topic.label)).toEqual(['The basics', 'Staking & rewards', 'Privacy & security', 'Design & rollout']);
  });

  it('names the release under review and the notes that carry the instructions', () => {
    expect(shared.release).toEqual({ reviewed: releaseTag, instructions: instructionsTag, instructionsNotes: `https://github.com/ShieldedLabs/crosslink_monolith/releases/tag/${instructionsTag}`, releases: 'https://github.com/ShieldedLabs/crosslink_monolith/releases' });
  });

  it('lists each resource once, with a secure link and the kind the portal files it under', () => {
    expect(new Set(shared.resources.map(resource => resource.id)).size).toBe(shared.resources.length);
    for (const resource of shared.resources) expect(new URL(resource.href).protocol).toBe('https:');
    const kinds = (kind: string) => shared.resources.filter(resource => resource.kind === kind).map(resource => resource.id);
    expect(kinds('FAQ')).toEqual(['crosslink-faq']);
    expect(kinds('Roadmap')).toEqual(['crosslink-roadmap']);
    expect(kinds('Simulator')).toEqual(['crosslink-simulator']);
    expect(kinds('ZIP draft')).toHaveLength(4);
    expect(kinds('Repository')).toEqual(['crosslink_monolith', 'crosslink_book']);
    expect(shared.resources.find(resource => resource.id === 'crosslink-handbook')?.href).toBe('https://shieldedlabs.github.io/zebra-crosslink/print.html');
    // Only public addresses: nothing here may point at the portal's own pages.
    for (const resource of shared.resources) expect(resource.href).not.toMatch(/railway\.app|127\.0\.0\.1|localhost/);
  });
});
