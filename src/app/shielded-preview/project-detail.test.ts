import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { projects } from '@/lib/shielded-preview/content';
import { crosslinkFeed } from '@/lib/shielded-preview/crosslink/feed';
import { crosslinkStatus } from '@/lib/shielded-preview/crosslink/status';
import { crosslinkElsewhere } from '@/lib/shielded-preview/crosslink/elsewhere';
import { crosslinkFacts } from '@/lib/shielded-preview/crosslink/facts';
import { crosslinkRoadmap } from '@/lib/shielded-preview/crosslink/roadmap';
import { debates, debateTopics } from '@/lib/shielded-preview/transparency/debates';
import { debateDates } from '@/lib/shielded-preview/transparency/dates';
import type { PortalData, Repository } from '@/lib/shielded-preview/types';
import { activityHref } from '@/lib/shielded-preview/development-navigation';
import { sourceHref, sourceOpensInPortal } from '@/lib/shielded-preview/editorial/library';
import { officialProjectExcerpts } from '@/lib/shielded-preview/official-project-excerpts';
import { projectPublications, publicationQuote } from '@/lib/shielded-preview/project-publications';
import ProjectDetail from './project-detail';

const data: PortalData = { repos: [], grants: [], checkedAt: '2026-10-25', grantsState: 'unavailable', grantsFetchedAt: null };
const nsm = projects.find(project => project.id === 'nsm')!;
// A citation opens the local document that holds its text; anything else opens the source.
const sourceLink = (source: string) => `href="${sourceHref(source).replaceAll('&', '&amp;')}"`;
const renderFaq = (record: string | null) => renderToStaticMarkup(createElement(ProjectDetail, {
  project: nsm, section: 'faq', record, data, glyph: null, onSection: () => {}, onFollow: () => {},
}));

describe('Official project excerpts', () => {
  it.each(projects)('presents the published text of $name as the source’s own', project => {
    const render = (section: string) => renderToStaticMarkup(createElement(ProjectDetail, { project, section, record: null, data, glyph: null, onSection: () => {}, onFollow: () => {} }));
    const overview = render('overview');
    expect(overview).toContain('Stated purpose');
    for (const phrase of ['Why it matters', 'What comes next', 'Explore progress']) expect(`${overview} ${render('progress')}`).not.toContain(phrase);
  });

  it.each(projects)('preserves the Shielded Labs quote and opens its actual source for $name', project => {
    const excerpt = officialProjectExcerpts[project.id];
    const markup = renderToStaticMarkup(createElement(ProjectDetail, {
      project, section: 'overview', record: null, data, glyph: null, onSection: () => {}, onFollow: () => {},
    }));
    const quotedParagraph = renderToStaticMarkup(createElement('p', null, `“${excerpt.text}”`));
    expect(markup).toContain(quotedParagraph);
    expect(markup).toContain(`cite="${excerpt.source}"`);
    expect(markup).toContain(sourceLink(excerpt.source));
    expect(markup).toContain(`aria-label="Shielded Labs source for ${project.name}"`);
    expect(new URL(excerpt.source).hostname).toBe('shieldedlabs.net');
    if (!sourceOpensInPortal(excerpt.source)) expect(markup).toContain(`href="${excerpt.source}" aria-label="Shielded Labs source for ${project.name}" target="_blank"`);
  });
});

describe('Official presentation and progress', () => {
  it.each(projects)('uses the same sourced progress and next steps across tabs for $name', project => {
    const copy = projectPublications[project.id];
    for (const section of ['overview', 'progress']) {
      const markup = renderToStaticMarkup(createElement(ProjectDetail, {
        project, section, record: null, data, glyph: null, onSection: () => {}, onFollow: () => {},
      }));
      for (const excerpt of [copy.progress, copy.next, ...(section === 'overview' ? [copy.presentation] : [])]) {
        const quote = publicationQuote(excerpt);
        if (quote !== null) expect(markup).toContain(renderToStaticMarkup(createElement('q', { cite: excerpt.source }, quote)));
        for (const step of excerpt.steps ?? []) expect(markup).toContain(renderToStaticMarkup(createElement('q', { cite: excerpt.source }, step)));
        expect(markup).toContain(sourceLink(excerpt.source));
      }
      if (copy.next.text === null && !copy.next.steps?.length) expect(markup).toContain('Not specified in this source.');
      else expect(markup).not.toContain('Not specified in this source.');
    }
  });
});

describe('Project FAQ direct records', () => {
  it('opens the project FAQ when no record is specified or its record matches', () => {
    for (const record of [null, 'nsm-guide']) {
      const markup = renderFaq(record);
      expect(markup).toContain('Search questions and answers');
      expect(markup).not.toContain('Document not found');
    }
  });

  it('does not substitute another document for a missing or foreign FAQ record', () => {
    for (const record of ['missing-record', 'crosslink-faq', 'nsm-simulator']) {
      const markup = renderFaq(record);
      expect(markup).toContain('Document not found');
      expect(markup).not.toContain('Search questions and answers');
      expect(markup).toContain('?view=projects&amp;project=nsm&amp;section=faq');
    }
  });
});

describe('Project development records', () => {
  const repository = (name: string, fork = false): Repository => ({
    name, fork, branch: 'main', description: '', language: 'Rust', url: `https://github.com/ShieldedLabs/${name}`,
    fetchedAt: '2026-11-01T12:00:00Z', state: 'snapshot',
    commits: [{ sha: 'a'.repeat(40), title: 'Shared change', author: 'Example', login: 'example', date: '2026-10-31T12:00:00Z', url: `https://github.com/ShieldedLabs/${name}/commit/${'a'.repeat(40)}` }],
  });
  const renderDevelopment = (id: string, repos: Repository[] = []) => renderToStaticMarkup(createElement(ProjectDetail, {
    project: projects.find(project => project.id === id)!, section: 'development', record: null,
    data: { ...data, repos }, glyph: null, onSection: () => {}, onFollow: () => {},
  }));
  const hrefAttribute = (href: string) => `href="${href.replaceAll('&', '&amp;')}"`;

  it.each(projects)('opens Development directly for $name, without falling back to Overview', project => {
    const markup = renderDevelopment(project.id);
    expect(markup).toContain('id="project-development"');
    expect(markup).not.toContain('id="project-overview"');
    if (!project.repos.length) {
      expect(markup).toContain('No repository linked yet');
      expect(markup).toContain(`?view=projects&amp;project=${project.id}&amp;section=resources`);
      expect(markup).not.toContain('Repository activity is currently unavailable');
    }
  });

  it('keeps fork context in repository, commit and explorer links', () => {
    const repo = repository('zebra-dynamic-fees', true);
    const markup = renderDevelopment('fees', [repo]);
    for (const record of [undefined, `repo:${repo.name}`, `commit:${repo.commits[0].sha}`]) {
      expect(markup).toContain(hrefAttribute(activityHref({ repo: repo.name, includeForks: true, record })));
    }
    expect(markup).toContain('Fork repository');
    expect(markup).toContain('excluded from core activity totals');
  });

  it('deduplicates shared hashes and only links repositories belonging to the project', () => {
    const markup = renderDevelopment('crosslink', [repository('crosslink_monolith'), repository('crosslink_book'), repository('zero')]);
    expect(markup.match(/Shared change/g)).toHaveLength(1);
    expect(markup).toContain(hrefAttribute(activityHref({ repo: 'crosslink_monolith', record: `commit:${'a'.repeat(40)}` })));
    expect(markup).not.toContain('repo%3Azero');
  });

  it('distinguishes unavailable repository data from an empty commit sample', () => {
    const missing = renderDevelopment('crosslink', [repository('crosslink_monolith')]);
    expect(missing).toContain('Crosslink docs');
    expect(missing).toContain('Repository record currently unavailable');
    expect(missing).not.toContain('repo%3Acrosslink_book');
    const empty = renderDevelopment('zero', [{ ...repository('zero'), commits: [] }]);
    expect(empty).toContain('No commits are available in this repository sample');
    expect(empty).toContain('Saved record');
    expect(empty).not.toContain('No repository linked yet');
  });

  it('shows where Crosslink stands in the governance process its FAQ describes, on its page only', () => {
    const overview = (id: string) => renderToStaticMarkup(createElement(ProjectDetail, { project: projects.find(project => project.id === id)!, section: 'overview', record: null, data, glyph: null, onSection: () => {}, onFollow: () => {} }));
    const status = crosslinkStatus();
    const page = overview('crosslink');
    expect(page).toContain('>Where it stands</h2>');
    expect(page).toContain(`“${status.quote}”`);
    for (const step of status.steps) {
      expect(page).toContain(step.step);
      expect(page).toContain(step.state);
    }
    expect(page).toContain('href="#project-zips"');
    expect(page).toContain('href="?view=projects&amp;project=crosslink&amp;section=debate"');
    expect(page).not.toContain('href="?view=governance&amp;section=transparency#debate-crosslink"');
    // The box reports the process; it does not forecast or invite.
    const box = page.slice(page.indexOf('id="project-status"'), page.indexOf('id="project-zips"'));
    for (const phrase of ['Join', 'Help shape', 'coming soon', 'on track']) expect(box).not.toContain(phrase);
    for (const id of ['nsm', 'ironwood', 'zero']) expect(overview(id)).not.toContain('Where it stands');
  });

  it('opens Crosslink through two doors, one for newcomers and one for protocol engineers', () => {
    const overview = (id: string) => renderToStaticMarkup(createElement(ProjectDetail, { project: projects.find(project => project.id === id)!, section: 'overview', record: null, data, glyph: null, onSection: () => {}, onFollow: () => {} }));
    const page = overview('crosslink');
    expect(page).toContain('aria-label="Choose where to start"');
    // Two buttons at the top of the overview, above the cards, with the first one chosen.
    expect(page).toMatch(/<button type="button" aria-pressed="true" aria-controls="project-start"><strong>New to Crosslink<\/strong>/);
    expect(page).toMatch(/<button type="button" aria-pressed="false" aria-controls="project-start"><strong>Protocol engineers<\/strong>/);
    expect(page.indexOf('aria-label="Choose where to start"')).toBeLessThan(page.indexOf('id="project-overview"'));
    expect(page).toContain('id="project-start"');
    const newcomers = page.slice(page.indexOf('id="start-new"'), page.indexOf('id="start-engineers"'));
    const engineers = page.slice(page.indexOf('id="start-engineers"'), page.indexOf('Test guide &amp; community tools'));
    // The first door is the reading the page already opened with; the second is hidden until chosen.
    for (const title of ['Crosslink overview', 'Crosslink FAQ', 'Crosslink economics']) expect(newcomers).toContain(title);
    expect(page).toMatch(/id="start-engineers"[^>]*hidden=""/);
    for (const title of ['Crosslink engineering handbook', 'ZIP drafts', 'Development']) expect(engineers).toContain(title);
    expect(engineers).toContain('href="#project-zips"');
    expect(engineers).toContain('href="?view=projects&amp;project=crosslink&amp;section=development"');
    for (const id of ['nsm', 'ironwood', 'zero']) expect(overview(id)).not.toContain('Choose where to start');
  });

  it('lists what changed in Crosslink as one dated feed on its Progress tab', () => {
    const progress = (id: string) => renderToStaticMarkup(createElement(ProjectDetail, { project: projects.find(project => project.id === id)!, section: 'progress', record: null, data, glyph: null, onSection: () => {}, onFollow: () => {} }));
    const feed = crosslinkFeed();
    const page = progress('crosslink');
    expect(page).toContain('>Updates</h2>');
    expect(page).toContain('aria-label="Filter updates by kind"');
    expect(page).toContain(`All<span>${feed.length}</span>`);
    for (const kind of ['Posts', 'Videos', 'Releases', 'Milestones']) expect(page).toContain(`>${kind}<span>`);
    // Newest first, ten at a time, with the rest one press away.
    const shown = page.slice(page.indexOf('id="project-updates"'));
    for (const item of feed.slice(0, 10)) expect(shown).toContain(item.title.replaceAll('&', '&amp;'));
    expect(shown).not.toContain(feed[10].title.replaceAll('&', '&amp;'));
    expect(shown).toContain(`Show all ${feed.length}`);
    expect(shown).toContain('href="https://github.com/ShieldedLabs/crosslink_monolith/releases/tag/v19"');
    for (const id of ['nsm', 'ironwood', 'zero']) expect(progress(id)).not.toContain('id="project-updates"');
  });

  it('shows the Crosslink debate inside the project page, from the Transparency record', () => {
    const render = (id: string, section: string) => renderToStaticMarkup(createElement(ProjectDetail, { project: projects.find(project => project.id === id)!, section, record: null, data, glyph: null, onSection: () => {}, onFollow: () => {} }));
    const debate = debates.find(item => item.id === 'crosslink')!;
    const dates = debateDates(debate)!;
    const page = render('crosslink', 'debate');
    expect(page).toContain('>Debate</h2>');
    expect(page).toContain(debate.question);
    expect(page).toContain(debate.status);
    expect(page).toContain(dates.summary);
    expect(page).toContain('Sources checked on');
    expect(page).toContain(`dateTime="${crosslinkRoadmap.milestones[0].date}"`);
    for (const side of debate.sides) expect(page).toContain(side.short);
    // One topic: no tabs for the other debates, and a way to the page that holds them all.
    expect(page).not.toContain('role="tablist"');
    for (const other of debates.filter(item => item.id !== 'crosslink')) expect(page).not.toContain(other.question);
    expect(page).toContain('href="?view=governance&amp;section=transparency#debate-crosslink"');
    // Only Crosslink has the tab; a project without it falls back to its overview.
    expect(render('crosslink', 'overview')).toContain('>Debate</a>');
    expect(render('nsm', 'overview')).not.toContain('section=debate');
    expect(render('nsm', 'debate')).toContain('>Stated purpose</h2>');
  });

  it('links every other Crosslink page of the portal from the project overview', () => {
    const overview = (id: string) => renderToStaticMarkup(createElement(ProjectDetail, { project: projects.find(project => project.id === id)!, section: 'overview', record: null, data, glyph: null, onSection: () => {}, onFollow: () => {} }));
    const page = overview('crosslink');
    expect(page).toContain('>Elsewhere in the portal</h2>');
    for (const row of crosslinkElsewhere()) {
      expect(page).toContain(`href="${row.href.replaceAll('&', '&amp;')}"`);
      expect(page).toContain(row.detail);
    }
    for (const id of ['nsm', 'ironwood', 'zero']) expect(overview(id)).not.toContain('Elsewhere in the portal');
  });

  it('opens the Crosslink page with figures from its records and the feature net', () => {
    const render = (id: string, section: string) => renderToStaticMarkup(createElement(ProjectDetail, { project: projects.find(project => project.id === id)!, section, record: null, data, glyph: null, onSection: () => {}, onFollow: () => {} }));
    const page = render('crosslink', 'overview');
    const top = page.slice(0, page.indexOf('aria-label="Project sections"'));
    expect(top).toContain('aria-label="Crosslink at a glance"');
    for (const fact of crosslinkFacts(data.crosslinkRelease?.tag)) {
      expect(top).toContain(`<a href="${fact.href.replaceAll('&', '&amp;')}"><strong>${fact.value}</strong><span>${fact.label}</span></a>`);
    }
    // Before the first reading arrives the box says so, names its source and says it is a test network.
    expect(top).toContain('>Feature net</h2>');
    expect(top).toContain('Reading the feature net…');
    expect(top).toContain('href="https://crosslinkscan.org"');
    expect(top).toContain('has no value');
    expect(top).not.toContain('Shielded Labs explorer');
    // Other tabs keep the short header, and other projects have no such strip.
    expect(render('crosslink', 'progress')).not.toContain('Crosslink at a glance');
    for (const id of ['nsm', 'ironwood', 'zero']) expect(render(id, 'overview')).not.toContain('Crosslink at a glance');
  });

  it('offers every debate on the Transparency page and one on a project page', () => {
    expect(debateTopics()).toBe(debates);
    expect(debateTopics('crosslink').map(item => item.id)).toEqual(['crosslink']);
  });
});
