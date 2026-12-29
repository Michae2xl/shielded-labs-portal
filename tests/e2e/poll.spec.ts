import { expect, test } from '@playwright/test';
import { open, sidewaysOverflow } from './support';
import { NU7_1_TURNOUT, WALLET_LOGOS, buildSnapshot } from '../../src/lib/shielded-preview/poll-turnout/turnout';
import { POLLS, SAPLING_COINHOLDERS } from '../../src/lib/shielded-preview/governance-polls';
import { ZKOOL_SETTINGS } from '../../src/lib/shielded-preview/poll-turnout/participation';

const LAUNCH = { host: 'governance.shieldedlabs.net' };

test.describe('The poll as a site of its own', () => {
  for (const width of [375, 1440]) {
    test(`the footer follows the page theme at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: 'light' });
      await open(page, '/poll?poll=nu7-1');
      const footer = page.locator('footer');
      const surface = () => footer.evaluate(el => getComputedStyle(el.parentElement!).backgroundColor);
      const light = await surface();
      await expect(footer).toHaveCSS('background-color', light);
      await page.getByRole('button', { name: 'Switch to the dark theme' }).click();
      await expect.poll(surface).not.toBe(light);
      await expect(footer).toHaveCSS('background-color', await surface());
      expect(await sidewaysOverflow(page)).toBe(0);
    });

    test(`both rounds share the menu and footer at ${width}px and each link opens its own section`, async ({ page }) => {
      await page.setViewportSize({ width, height: 667 });
      const nav = page.getByRole('navigation', { name: 'Poll sections' });
      const links = nav.getByRole('link');
      const menuLayout = () => links.evaluateAll(items => items.map(a => {
        const { width, height, x, y } = a.getBoundingClientRect();
        const origin = a.parentElement!.getBoundingClientRect();
        return [width, height, x - origin.x, y - origin.y, a.querySelector('path')!.getAttribute('d'), getComputedStyle(a).fontSize];
      }));
      const footerLinks = () => page.locator('footer a').evaluateAll(items => items.map(a => [a.textContent, a.getAttribute('href')]));
      const guideSizes = () => page.getByRole('region', { name: 'How to participate', exact: true }).locator('ol > li').evaluateAll(items => items.map(item => item.getBoundingClientRect().width));
      const structure = () => page.locator('#take-part-heading').evaluate(heading =>
        Array.from(heading.closest('section')!.parentElement!.children, el => [el.tagName, el.className, el.getBoundingClientRect().width]));
      const videoSize = () => page.getByRole('region', { name: 'Video tutorials' }).locator('ul img').first().evaluate(item => item.getBoundingClientRect().width);
      let referenceMenu: Awaited<ReturnType<typeof menuLayout>>;
      let referenceFooter: Awaited<ReturnType<typeof footerLinks>>;
      let referenceCards: number[];
      let referenceVideo: number;
      let referenceLayout: Awaited<ReturnType<typeof structure>>;
      for (const poll of ['nu7-1', 'sapling-pause']) {
        await open(page, '/poll?poll=' + poll);
        await expect(links).toHaveText(['Results', 'How to participate', 'Video tutorials', 'Coinholder activity by question', 'Panels', 'Miner sentiment']);
        const groups = page.getByRole('region', { name: 'How to participate', exact: true }).locator('ol > li');
        await expect(groups).toHaveCount(3);
        await expect(groups.first().locator('img')).toHaveCount(4);
        await expect(groups.first().getByRole('link', { name: 'Noir' })).toHaveAttribute('href', 'https://www.zknoir.com/');
        await expect(groups.last().locator('img')).toHaveCount(4);
        await expect(groups.last().locator('img[src*="zcash-en-espanol.png"]')).toHaveCount(1);
        await expect(groups.first().getByRole('textbox', { name: 'Zkool settings link' })).toHaveValue(ZKOOL_SETTINGS);
        await nav.scrollIntoViewIfNeeded();
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await expect(nav).toBeInViewport({ ratio: 1 });
        if (poll === 'nu7-1') {
          referenceMenu = await menuLayout();
          referenceFooter = await footerLinks();
          referenceCards = await guideSizes();
          referenceVideo = await videoSize();
          referenceLayout = await structure();
        } else {
          expect(await menuLayout()).toEqual(referenceMenu!);
          expect(await footerLinks()).toEqual(referenceFooter!);
          expect(await guideSizes()).toEqual(referenceCards!);
          expect(await videoSize()).toBe(referenceVideo!);
          expect(await structure()).toEqual(referenceLayout!);
        }
        expect(await links.evaluateAll(items => {
          const sections = items.map(a => document.getElementById((a as HTMLAnchorElement).hash.slice(1))!);
          return sections.every((el, i) => el && (i === 0 || (sections[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0));
        })).toBe(true);
        for (const link of await links.all()) {
          const hash = (await link.getAttribute('href'))!;
          await link.click();
          await expect(page).toHaveURL(new RegExp(hash + '$'));
          await expect.poll(() => page.locator(hash).evaluate(el => {
            const top = el.getBoundingClientRect().top;
            return top >= document.querySelector('header')!.getBoundingClientRect().bottom && top < window.innerHeight / 2;
          })).toBe(true);
        }
        expect(await sidewaysOverflow(page)).toBe(0);
      }
    });

    test(`miner cards and manual verification work at ${width}px`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 900 });
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.route('**/api/shielded-preview/miner-poll', route => route.fulfill({ json: {
        phase: 'counting', height: 3591399, tallied: 200, withBallot: 50, questions: null, updatedAt: '2026-11-20T02:00:00Z',
      } }));
      await open(page, '/poll#miner-sentiment');
      const card = page.locator('#miner-sentiment');
      await expect(card.locator('dt')).toHaveText(['Status', 'Blocks tallied', 'Blocks with a ballot']);
      await expect(card.getByText('25.0% of tallied blocks')).toBeVisible();
      for (const value of await card.locator('dt + dd').all()) {
        await expect(value).toHaveCSS('text-align', 'center');
      }
      const boxes = await card.locator('dl > div').evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
      expect(boxes[1]).toBe(boxes[2]);
      if (width === 375) expect(boxes[1]).toBeGreaterThan(boxes[0]);
      else expect(boxes[1]).toBe(boxes[0]);
      const resources = card.getByRole('navigation', { name: 'Miner poll resources' });
      const resourceLinks = resources.getByRole('link');
      await expect(resourceLinks).toHaveText(['Official tally', 'Poll rules', 'Ballot builder source', 'Foundation announcement']);
      await expect(resourceLinks.first()).toHaveAttribute('href', 'https://upbqdn.github.io/miner-poll/tally/nu7-1.html');
      for (const item of await resourceLinks.all()) {
        await expect(item).toBeVisible();
        await expect(item).toHaveAttribute('target', '_blank');
        expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const copy = card.getByRole('button', { name: 'Copy command' });
      await expect(copy).toBeHidden();
      await card.getByText('Verify the tally', { exact: true }).press('Enter');
      await copy.click();
      await expect(card.getByText('Command copied.')).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await card.locator('pre code').textContent());
      expect(await sidewaysOverflow(page)).toBe(0);
    });

    test(`coinholders see the mainnet height and its block time at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route('**/api/shielded-preview/chain-tip', route => route.fulfill({ json: {
        height: 3590254, time: '2026-11-19T17:15:44.000Z',
      } }));
      await open(page, '/poll?poll=nu7-1');
      const card = page.locator('#how-to-take-part li').filter({ has: page.getByRole('heading', { name: 'Coinholders', exact: true }) });
      const time = card.locator('time');
      await expect(time).toHaveText('17:15:44 UTC');
      await expect(card.getByText('3,590,254')).toBeVisible();
      const title = await card.getByRole('heading', { name: 'Coinholders' }).boundingBox();
      const stamp = await time.boundingBox();
      expect(stamp!.x).toBeGreaterThanOrEqual(title!.x + title!.width);
      expect(await sidewaysOverflow(page)).toBe(0);
    });

    test(`coinholders can play each wallet tutorial at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, '/poll?poll=nu7-1');
      await page.getByRole('link', { name: 'Watch wallet tutorials' }).click();
      const gallery = page.getByRole('region', { name: 'Video tutorials' });
      await expect(gallery.locator('video')).toHaveCount(0);
      for (const title of ['Vizor on desktop', 'Vizor on mobile', 'Zodl on mobile']) {
        const trigger = gallery.getByRole('button', { name: `Watch ${title}` });
        await trigger.click();
        const player = page.getByRole('dialog', { name: title }).locator('video');
        await expect.poll(() => player.evaluate(v => (v as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
        await player.evaluate(v => { (v as HTMLVideoElement).textTracks[0].mode = 'showing'; });
        await expect.poll(() => player.evaluate(v => (v as HTMLVideoElement).textTracks[0].cues?.length ?? 0)).toBeGreaterThan(0);
        await page.getByRole('button', { name: 'Close video' }).click();
        await expect(player).toHaveCount(0);
        await expect(trigger).toBeFocused();
      }
      expect(await sidewaysOverflow(page)).toBe(0);
    });

    test(`official questions expand and coinholder bars keep their own units at ${width}px`, async ({ page }, testInfo) => {
      const now = Date.parse('2026-11-17T16:30:00Z');
      const snapshot = buildSnapshot(NU7_1_TURNOUT, {
        bodies: {
          coinholders: {
            state: 'fetched', observedAt: '2026-11-17T16:29:00Z',
            data: { value: 18120, points: [], eligible: null, approximate: false, questions: [4800, 4700, 4600, 4000, 20].map((shares, index) => ({ id: index + 1, shares })) },
          },
        },
        casts: { state: 'fetched', observedAt: '2026-11-17T16:28:00Z', data: { height: 900, questions: { 1: 51, 2: 50, 3: 49, 4: 48, 5: 47 } } },
        // The submission servers' queue: shares sent on the first two days, the rest scheduled up to 29 Nov.
        queue: { state: 'fetched', observedAt: '2026-11-17T16:29:30Z', data: {
          servers: 15, asked: 15, waiting: 2100, overdue: 0, failed: 0, sent: 18100, lastDueAt: '2026-11-29T23:10:00.000Z', perHour: 40,
          days: Array.from({ length: 16 }, (_, i) => ({
            day: Date.parse('2026-11-16T00:00:00Z') + i * 86_400_000,
            sent: i === 0 ? 9000 : i === 1 ? 9100 : 0,
            waiting: i === 1 ? 300 : i > 1 && i < 14 ? 150 : 0,
          })),
        } },
        roster: 203, chainStatus: 'active',
      }, now);
      await page.setViewportSize({ width, height: 900 });
      await page.clock.setFixedTime(now);
      await page.route('**/api/shielded-preview/turnout', (route) => route.fulfill({ json: snapshot }));
      const errors = await open(page, '/poll?poll=nu7-1');
      const questions = page.getByRole('region', { name: 'Coinholder activity by question', exact: true });
      const totals = page.getByLabel('Coinholder activity across all questions');
      await expect(page.getByRole('link', { name: 'Coinholder activity by question' })).toHaveAttribute('href', '#poll-turnout-questions');
      await expect(totals).toContainText('245');
      await expect(totals).toContainText('18,120');
      for (const value of await totals.locator('dt + dd').all()) await expect(value).toHaveCSS('text-align', 'center');
      // Casts, the shares on the chain and the shares still queued, then the queue laid on the poll's days.
      await expect(totals.locator('dt')).toHaveText(['Casts', 'Shares on chain', 'In queue']);
      await expect(totals).toContainText('≈ 2,100');
      await expect(totals).toContainText('shares scheduled through 29 Nov');
      await expect(totals).toContainText('15 servers answering');
      const byDay = questions.getByRole('region', { name: 'Shares by day', exact: true });
      await expect(byDay.locator('ol > li')).toHaveCount(16);
      await expect(byDay.locator('ol > li[data-today]')).toHaveAccessibleName('17 Nov: 9,100 sent, 300 scheduled');
      const columns = await byDay.locator('ol > li').evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map((box) => [box.left, box.right, box.top]));
      const strip = await byDay.boundingBox();
      // One row of columns, inside the block, none on top of the next.
      expect(new Set(columns.map(([, , top]) => Math.round(top))).size).toBe(1);
      columns.forEach(([left, right], i) => {
        expect(left).toBeGreaterThanOrEqual(strip!.x - 0.5);
        expect(right).toBeLessThanOrEqual(strip!.x + strip!.width + 0.5);
        if (i) expect(left).toBeGreaterThanOrEqual(columns[i - 1][1] - 0.5);
      });
      expect(await sidewaysOverflow(page)).toBe(0);
      const questionRows = questions.locator('ol > li > details > summary');
      await expect(questionRows).toHaveCount(5);
      const unitPositions = await questionRows.evaluateAll(rows => rows.map(row =>
        [...row.querySelectorAll('small')].map(unit => unit.getBoundingClientRect().left)
      ));
      for (const [casts, shares] of unitPositions) {
        expect(casts).toBeCloseTo(unitPositions[0][0], 0);
        expect(shares).toBeCloseTo(unitPositions[0][1], 0);
      }
      await expect(questions.locator('summary').first()).toContainText('51 casts');
      await expect(questions.locator('details[open]')).toHaveCount(0);
      await expect(questions.locator('summary').first()).toContainText('4,800 shares');
      await expect(questions.locator('summary [style*="width"]')).toHaveCount(0);
      const first = questions.locator('summary').first();
      await expect(questions.getByText('[ZIP] Wind Down Zcash Community Grants', { exact: true })).toBeHidden();
      await first.focus();
      await first.press('Enter');
      await expect(questions.getByText('[ZIP] Wind Down Zcash Community Grants', { exact: true })).toBeVisible();
      await expect(questions.getByText('Do you support the Wind Down Zcash Community Grants proposal?', { exact: true })).toBeVisible();
      await expect(questions.getByRole('list', { name: 'Answer options' }).getByRole('listitem')).toHaveText(['Support', 'Oppose', 'Abstain']);
      await first.press('Space');
      await expect(questions.getByText('[ZIP] Wind Down Zcash Community Grants', { exact: true })).toBeHidden();
      for (let index = 0; index < 5; index++) await questions.locator('summary').nth(index).click();
      await expect(questions.getByRole('list', { name: 'Answer options' })).toHaveCount(5);
      await expect(questions.getByRole('link', { name: 'Official ballot source' })).toHaveCount(5);
      const shares = page.getByRole('region', { name: 'Coinholder network activity', exact: true });
      await shares.locator('summary').click();
      await expect(shares.getByRole('listitem')).toHaveCount(5);
      await expect(shares.getByRole('listitem').first()).toHaveAccessibleName('Q1 Wind down ZCG: 4,800 shares');
      await expect(shares).toContainText('18,120');
      await expect(shares).toContainText('total shares');
      await expect(shares).not.toContainText('today');
      const resources = page.getByRole('region', { name: 'Resources', exact: true });
      await expect(resources.getByRole('link', { name: 'Zakura vote tracker' })).toHaveAttribute('href', 'https://zakura.com/voting/#vote-290ce255ee4c');
      await expect(questions.getByRole('link', { name: /Zakura/ })).toHaveCount(0);
      for (const theme of ['light', 'dark']) {
        if (await page.locator('html').getAttribute('data-gov-theme') !== theme) await page.getByRole('button', { name: `Switch to the ${theme} theme` }).click();
        expect(await sidewaysOverflow(page)).toBe(0);
        await shares.scrollIntoViewIfNeeded();
        await page.getByRole('region', { name: 'Panel ballots per day', exact: true }).screenshot({ path: testInfo.outputPath(`turnout-${theme}.png`) });
      }
      expect(errors).toEqual([]);
    });
  }

  test('shows the poll alone: its title, the live turnout, and no way into the rest of the portal', async ({ page }) => {
    await open(page, '/poll?poll=nu7-1');
    await expect(page.getByRole('heading', { level: 1, name: 'Governance Overview' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'NU7.1 poll' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Panels', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Panel ballots per day' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Governance sections' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Switch to the (light|dark) theme/ })).toBeVisible();
    // Links leave for public sources, write to a help address, or jump within the page; none leads into the portal.
    const internal = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')!).filter((href) => !/^(https?:|mailto:|#)/.test(href)));
    expect(internal).toEqual([]);
    const jumps = await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map((a) => [a.getAttribute('href'), Boolean(document.getElementById(a.getAttribute('href')!.slice(1)))]));
    expect(jumps).toContainEqual(['#how-to-take-part', true]);
    for (const jump of jumps) {
      expect([['#poll-results', true], ['#poll-turnout', true], ['#panel-ballots', true], ['#how-to-take-part', true], ['#poll-turnout-questions', true], ['#wallet-tutorials', true], ['#miner-sentiment', true]]).toContainEqual(jump);
    }
    await expect(page.getByRole('heading', { name: 'How to participate' })).toBeVisible();
    // The jump lands below the page's fixed bar, with the block's title in view.
    await page.getByRole('link', { name: 'How to participate' }).click();
    await expect.poll(() => page.evaluate(() => {
      const bar = document.querySelector('header')!.getBoundingClientRect().bottom;
      const title = document.getElementById('take-part-heading')!.getBoundingClientRect().top;
      return title >= bar;
    })).toBe(true);
    expect(await sidewaysOverflow(page)).toBe(0);
  });

  test('the four Sapling wallet icons, links and copy button fit narrow screens', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page, '/poll?poll=sapling-pause#round-participation');
    const card = page.getByRole('region', { name: 'How to participate', exact: true }).locator('ol > li').first();
    await expect(card.getByRole('img', { name: 'Vizor, ZODL, Zkool, Noir' })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Noir' })).toHaveAttribute('href', 'https://www.zknoir.com/');
    await expect(card.getByRole('button', { name: 'Copy' })).toBeVisible();
    expect(await card.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await sidewaysOverflow(page)).toBe(0);
  });

  test('the poll filter switches the page, keeps archive data isolated and supports shared links and Back', async ({ page }) => {
    const brasil = '2606a848-f5a1-4282-8676-0615a9f4636e';
    const hub = 'bada510d-c495-4df6-88f1-c9b1ce8a131d';
    const engineers = '78f17a76-896b-4ec2-8a9f-6bb0235d1498';
    const espanol = 'ea2e52d5-6ef2-4fba-bb72-57c2f1ac1dce';
    const spanishElection = 'https://vote.heliosvoting.org/helios/elections/' + espanol;
    const zcap = '1798020598765';
    const observedAt = '2026-12-27T12:15:00Z';
    await page.clock.setFixedTime(new Date(observedAt));
    const panels = [['Zcash Brasil', brasil], ['ZecHub', hub], ['Zcash Engineering Caucus', engineers], ['Zcash Español', espanol]];
    const snapshot = buildSnapshot({
      round: 'Sapling pause poll', opensAt: '2026-12-23T00:00:00Z', closesAt: '2027-01-05T23:59:00Z', previousLabel: '',
      questions: [{ id: 1, label: POLLS['sapling-pause'].ballot.question }],
      sources: [{ id: 'coinholders', name: 'Coinholders', kind: 'vote-chain', logos: WALLET_LOGOS, slot: 3, previous: null, round: SAPLING_COINHOLDERS.round },
        { id: zcap, name: 'ZCAP', kind: 'siv', electionId: zcap, logos: [], slot: 1,
          previous: { value: 146, eligible: 202, note: 'NU7.1', source: 'https://zfnd.org/zcap-polling-results-nu7-1/' },
          compareRoster: true, electorate: null, readings: [], liveUrl: 'https://siv.org/election/' + zcap,
          historyUrl: 'https://raw.githubusercontent.com/Michae2xl/shielded-labs-portal/turnout-data/zcap-sapling-pause.json' },
        ...panels.map(([name, id]) => ({ name, id, kind: 'helios' as const, electionUuid: id,
          opensAt: id === espanol ? '2026-12-27T11:04:24.293Z' : undefined, logos: [], slot: 1 as const, previous: null }))],
    }, { roster: 188, chainStatus: 'active',
      casts: { state: 'fetched', observedAt, data: { height: 999, questions: { 1: 3 } } },
      queue: { state: 'fetched', observedAt, data: {
        servers: 14, asked: 14, waiting: 7, overdue: 0, failed: 0, sent: 1, lastDueAt: '2026-12-27T23:59:00Z', perHour: 1,
        days: [{ day: Date.parse('2026-12-27T00:00:00Z'), sent: 1, waiting: 7 }],
      } },
      bodies: {
        coinholders: { state: 'fetched', observedAt, data: { value: 1, eligible: null, approximate: false, points: [], questions: [{ id: 1, shares: 1 }] } },
        [zcap]: { state: 'fetched', observedAt, data: { value: 3, eligible: null, approximate: false, points: [
          { at: Date.parse('2026-12-23T17:15:00Z'), value: 1 }, { at: Date.parse('2026-12-23T18:15:00Z'), value: 2 },
          { at: Date.parse(observedAt), value: 3 },
        ] } },
        [brasil]: { state: 'fetched', observedAt, data: { value: 0, eligible: 18, approximate: false, points: [] } },
        [hub]: { state: 'stale', observedAt, data: { value: 1, eligible: 24, approximate: false, points: [{ at: Date.parse(observedAt), value: 1 }] } },
        [engineers]: { state: 'unavailable', observedAt: null, data: null },
        [espanol]: { state: 'fetched', observedAt, data: { value: 1, eligible: 10, approximate: false, points: [{ at: Date.parse('2026-12-27T11:40:00Z'), value: 1 }] } },
      },
    }, Date.parse(observedAt));
    snapshot.miners = { state: 'fetched', observedAt, data: {
      phase: 'upcoming', height: null, tallied: 0, withBallot: 0, counts: null, updatedAt: observedAt,
    } };
    snapshot.coinholder = { state: 'fetched', observedAt, data: { shares: 1, weights: null } };
    await page.route('**/api/shielded-preview/turnout?poll=sapling-pause', route => route.fulfill({ json: snapshot }));
    const archiveRequests: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (/\/api\/shielded-preview\/(turnout|miner-poll)$/.test(url.pathname) && url.searchParams.get('poll') !== 'sapling-pause') archiveRequests.push(request.url());
    });
    await open(page, '/poll');
    const picker = page.getByRole('combobox', { name: 'Poll', exact: true });
    await expect(picker).toHaveValue('sapling-pause');
    await expect(page.getByRole('heading', { name: 'Sapling pause poll' })).toBeVisible();
    const clock = page.getByRole('complementary', { name: 'Poll status' });
    await expect(clock.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Day 5 of 14');
    await expect(clock).toContainText('5 Jan, 23:59 UTC');
    const guide = page.getByRole('region', { name: 'How to participate', exact: true });
    await expect(guide.getByRole('heading', { level: 4 })).toHaveText(['Coinholders', 'ZCAP members', 'Community panels']);
    await expect(guide.getByRole('link', { name: 'ZCAP election on SIV' })).toHaveAttribute('href', 'https://siv.org/election/' + zcap);
    await expect(guide).toContainText('Zcash Brasil and Zcash Español require one answer.');
    for (const [panel, id] of panels) {
      await expect(guide.getByRole('link', { name: `Open the ${panel} ballot on Helios` })).toHaveAttribute('href', `https://vote.heliosvoting.org/helios/elections/${id}/view`);
    }
    await expect(guide.getByRole('link', { name: 'Watch the Zkool migration tutorial' })).toHaveAttribute('href', '#round-tutorials');
    const videos = page.getByRole('region', { name: 'Video tutorials' });
    await expect(videos.locator('iframe')).toHaveCount(0);
    await videos.getByRole('button', { name: /Zkool/ }).click();
    await expect(videos.getByRole('dialog')).toBeVisible();
    await expect(videos.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/1VNInLaUKyg/);
    await expect(videos.getByRole('link', { name: 'Watch on YouTube' })).toHaveAttribute('href', 'https://youtu.be/1VNInLaUKyg');
    await videos.getByRole('button', { name: 'Close video' }).click();
    const activity = page.getByRole('region', { name: 'Coinholder activity by question' });
    await expect(activity.getByRole('link', { name: /wallet site/ })).toHaveCount(4);
    const noir = activity.getByRole('link', { name: 'Noir, wallet site' });
    await expect(noir).toHaveAttribute('href', 'https://www.zknoir.com/');
    await noir.scrollIntoViewIfNeeded();
    await expect(noir.locator('img')).not.toHaveJSProperty('naturalWidth', 0);
    const totals = activity.getByLabel('Coinholder activity across all questions');
    await expect(totals.locator('dt')).toHaveText(['Casts', 'Shares on chain', 'In queue']);
    await expect(totals.locator('dt + dd')).toHaveText(['3', '1', '≈ 7']);
    await expect(totals.locator('time').first()).toHaveAttribute('datetime', observedAt);
    const question = activity.locator('ol > li > details > summary');
    await expect(question).toContainText('3 casts');
    await expect(question).toContainText('1 share');
    await question.click();
    await expect(activity.getByRole('list', { name: 'Answer options' }).getByRole('listitem')).toHaveCount(3);
    const network = activity.getByRole('region', { name: 'Coinholder network activity', exact: true });
    await network.locator('summary').click();
    await expect(network.getByRole('list', { name: 'Latest shares by question' }).getByRole('listitem')).toHaveCount(1);
    const resources = page.getByRole('region', { name: 'Resources', exact: true });
    await expect(resources.getByRole('link')).toHaveText(['Zcash Forum', 'Joint proposal', 'Coinholder vote chain', 'Miner poll']);
    for (const link of await resources.getByRole('link').all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    }
    await resources.locator('summary').click();
    await expect(resources.getByRole('region', { name: 'Coinholder protocol comparison' }).getByRole('table')).toBeVisible();
    const miners = page.getByRole('region', { name: 'Miner sentiment' });
    await expect(miners).toContainText('Not started');
    await expect(miners).toContainText('31,101 eligible blocks');
    await expect(miners.getByRole('link', { name: 'Official tally' })).toHaveAttribute('href', 'https://miner-poll.zfnd.org/');
    await expect(miners.getByRole('link', { name: 'Foundation announcement' })).toHaveAttribute('href', /\/60513$/);
    await expect(miners.locator('pre code')).toHaveText('miner-poll tally --election sapling-pause --options 3 --network mainnet --start 3722500 --end 3753600');
    await expect(miners.locator('dt')).toHaveText(['Status', 'Blocks tallied', 'Blocks with a ballot']);
    await expect(miners.locator('summary')).toHaveText(['Results by question', 'Verify the tally']);
    const verification = page.locator('#coinholder-result details[data-state]').filter({ has: page.locator('h3', { hasText: 'Verification' }) });
    await verification.locator(':scope > summary').click();
    await expect(verification.locator('details > summary')).toHaveCount(7);
    await expect(verification.locator('details > summary').last()).toContainText('1/4 checked');
    const spanishAudit = verification.locator('details').filter({ hasText: 'Zcash Español' });
    await expect(spanishAudit.locator('summary')).toContainText('1/2 checked');
    await spanishAudit.locator('summary').click();
    await expect(spanishAudit.getByRole('link', { name: 'Helios election' })).toHaveAttribute('href', spanishElection + '/view');
    await expect(spanishAudit.getByRole('link', { name: 'Voter list' })).toHaveAttribute('href', spanishElection + '/voters/list');
    const steps = page.getByRole('region', { name: 'Published timeline' }).getByRole('listitem');
    await expect(steps).toHaveCount(7);
    const spanishOpening = steps.filter({ hasText: 'Zcash Español voting opens' });
    await expect(spanishOpening.locator('time')).toContainText('27 Dec 2026');
    await expect(spanishOpening.locator('a')).toHaveAttribute('href', spanishElection + '/view');
    const rows = page.getByRole('table', { name: 'Sapling pause poll tallies by electorate' });
    const article = page.getByRole('article').filter({ has: rows });
    await expect(article).toContainText('Results after each poll closes · Coinholders 5 Jan, 18:00 UTC · Panels 5 Jan, 23:59 UTC');
    await expect(rows).not.toContainText(/Polling open|Results after/);
    const names = rows.getByRole('rowheader');
    await expect(names).toHaveText(['Coinholders', 'ZCAP', 'Zcash Brasil', 'ZecHub', 'Zcash Engineering Caucus', 'Zcash Español', 'Miners']);
    await expect(names.getByRole('link', { name: 'ZCAP ballot on SIV' })).toHaveAttribute('href', 'https://siv.org/election/' + zcap);
    for (const [panel, id] of panels) {
      await expect(names.getByRole('link', { name: panel + ' ballot on Helios', exact: true })).toHaveAttribute('href', 'https://vote.heliosvoting.org/helios/elections/' + id + '/view');
    }
    const turnout = (name: string) => rows.getByRole('row').filter({ has: page.getByText(name, { exact: true }) }).getByRole('cell');
    await expect(turnout('Zcash Brasil').getByRole('link', { name: /voter list/ })).toHaveAttribute('href', 'https://vote.heliosvoting.org/helios/elections/' + brasil + '/voters/list');
    await expect(turnout('Zcash Brasil')).toContainText('0 of 18');
    await expect(turnout('ZecHub')).toContainText('Last available');
    await expect(turnout('Zcash Engineering Caucus')).toContainText('Turnout unavailable');
    await expect(turnout('Zcash Español').getByRole('link', { name: /voter list/ })).toHaveAttribute('href', spanishElection + '/voters/list');
    await expect(turnout('Zcash Español')).toContainText('1 of 10');
    await expect(rows.getByRole('row').last()).toContainText('0 blocks');
    const roster = page.locator('#round-panels').getByRole('link', { name: /188 listed members on the public ZCAP list/ });
    await expect(roster).toBeVisible();
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const charts = page.locator('#round-panels li[data-kind] svg');
      await expect(charts).toHaveCount(5);
      const zcapTrack = page.locator('#round-panels li[data-kind="siv"] svg');
      const stroke = zcapTrack.locator('path[data-timing="recorded"]');
      await expect(stroke).toHaveCSS('stroke-dasharray', 'none');
      await expect(stroke).toHaveAttribute('d', /^M0\.0 [\d.]+ L/);
      await expect(zcapTrack.locator('path')).toHaveCount(2);
      await expect(zcapTrack.locator('g[data-state="live"] circle')).toHaveCount(2);
      const tops = await charts.evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
      expect(tops[0]).toBe(tops[1]);
      expect(tops[2]).toBe(tops[3]);
      if (width === 1440) {
        expect(new Set(tops).size).toBe(1);
        await expect(page.locator('#round-panels').getByText(/NU7.1 72%/)).toBeVisible();
      } else {
        const widths = await charts.evaluateAll(items => items.map(item => item.getBoundingClientRect().width));
        expect(tops[4]).toBeGreaterThan(tops[3]);
        expect(widths[4]).toBeGreaterThan(widths[3]);
      }
      expect(await sidewaysOverflow(page)).toBe(0);
      expect(await rows.getByRole('row').evaluateAll(items => items.every(row => {
        const name = row.querySelector('[role=rowheader]')!.getBoundingClientRect();
        const count = row.querySelector('[role=cell]')!.getBoundingClientRect();
        return name.right <= count.left || name.bottom <= count.top;
      }))).toBe(true);
    }
    await expect(page.locator('#round-panels').getByRole('heading', { level: 4 })).toHaveText(['ZCAP', ...panels.map(([name]) => name)]);
    await expect(page.getByRole('region', { name: 'Panel ballots per day' })).toContainText('Zcash Brasil');
    await expect(page.locator('#panel-ballots li[aria-label^="Zcash Español:"]')).toHaveAttribute('aria-label', /1 on 27 Dec/);
    await expect(page.locator('#wallet-tutorials')).toHaveCount(0);
    expect(archiveRequests).toEqual([]);
    await picker.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(picker).toBeFocused();
    await expect(picker).toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
    await expect(picker).not.toHaveCSS('box-shadow', 'none');
    await picker.selectOption('nu7-1');
    await expect(page).toHaveURL(/\?poll=nu7-1#poll-results$/);
    await expect(page.getByRole('heading', { name: 'NU7.1 poll' })).toBeVisible();
    await expect(page.locator(`a[href*="${espanol}"]`)).toHaveCount(0);
    await picker.selectOption('sapling-pause');
    await expect(page).toHaveURL(/\?poll=sapling-pause#poll-results$/);
    await page.reload();
    await expect(picker).toHaveValue('sapling-pause');
    await page.goBack();
    await expect(picker).toHaveValue('nu7-1');
    await open(page, '/poll#poll-results');
    await expect(picker).toHaveValue('nu7-1');

    // A cold visit to Panels must stay there when the section above grows.
    let release!: () => void;
    const ready = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/shielded-preview/turnout?poll=sapling-pause', async route => {
      await ready;
      await route.fulfill({ json: snapshot });
    });
    await page.goto('/poll?poll=sapling-pause#round-panels', { waitUntil: 'domcontentloaded' });
    const section = page.locator('#round-panels');
    const offset = () => section.evaluate(el => Math.abs(el.getBoundingClientRect().top - parseFloat(getComputedStyle(el).scrollMarginTop)));
    await expect.poll(offset).toBeLessThan(3);
    release();
    await expect(section.getByRole('heading', { name: 'ZCAP', exact: true })).toBeVisible();
    await expect.poll(offset).toBeLessThan(3);
  });

  test('returning to a poll replaces the original deep link with a single results anchor', async ({ page }) => {
    await open(page, '/poll?poll=sapling-pause#round-panels');
    const picker = page.getByRole('combobox', { name: 'Poll', exact: true });
    for (const id of ['nu7-1', 'sapling-pause', 'nu7-1', 'sapling-pause'] as const) {
      await picker.selectOption(id);
      await expect(picker).toHaveValue(id);
      await expect(page).toHaveURL('/poll?poll=' + id + '#poll-results');
      await expect(page.getByRole('heading', { name: POLLS[id].title, exact: true })).toBeVisible();
    }
    await page.goBack();
    await expect(picker).toHaveValue('nu7-1');
    await page.goForward();
    await expect(picker).toHaveValue('sapling-pause');
  });

  test('the Sapling countdown switches to the closed card at its own deadline', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-01-05T23:58:00Z') });
    await page.goto('/poll?poll=sapling-pause', { waitUntil: 'domcontentloaded' });
    const clock = page.getByRole('complementary', { name: 'Poll status' });
    await expect(clock.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Day 14 of 14');
    await page.clock.fastForward('01:00');
    await expect(clock).toContainText('Polls closed');
    await expect(clock).toContainText('Closed 5 Jan, 23:59 UTC. Results come from the organizers.');
    await expect(clock.getByRole('progressbar')).toHaveCount(0);
  });

  test('ballot choices align with their descriptions and stack on a phone', async ({ page }) => {
    await open(page, '/poll?poll=sapling-pause#round-ballot');
    const detail = page.locator('#round-ballot');
    await expect(detail.locator('dd')).toHaveCount(3);
    await expect(detail.locator('dd').first()).toBeVisible();
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 820 });
      const layout = await detail.evaluate(element => {
        const box = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
        const term = box('dt');
        const definition = box('dd');
        return {
          sideBySide: definition.left >= term.right,
          stacked: definition.top >= term.bottom && Math.abs(definition.left - term.left) < 1,
          linksFit: [...element.querySelectorAll('nav a')].every(link => link.getBoundingClientRect().right <= element.getBoundingClientRect().right),
        };
      });
      expect(layout, String(width)).toEqual({ sideBySide: width > 375, stacked: width === 375, linksFit: true });
      expect(await sidewaysOverflow(page)).toBe(0);
    }
  });

  test('the launch address serves the poll at its root and leads everything else back to it', async ({ request }) => {
    const root = await request.get('/', { headers: LAUNCH, maxRedirects: 0 });
    expect(root.status()).toBe(200);
    expect(await root.text()).toContain('Sapling pause poll');
    const archive = await request.get('/?poll=nu7-1', { headers: LAUNCH, maxRedirects: 0 });
    expect(await archive.text()).toContain('<h2 id="poll-title">NU7.1 poll</h2>');
    for (const path of ['/governance', '/governance?section=zips', '/landing/index.html']) {
      const response = await request.get(path, { headers: LAUNCH, maxRedirects: 0 });
      expect(response.status(), path).toBe(307);
      expect(response.headers().location, path).toBe('https://governance.shieldedlabs.net/');
    }
    expect((await request.get('/api/shielded-preview/governance', { headers: LAUNCH })).status()).toBe(404);
    expect((await request.get('/api/shielded-preview/turnout', { headers: LAUNCH })).status()).toBe(200);
  });

  test('the preview address keeps the whole portal', async ({ request }) => {
    expect((await request.get('/governance', { maxRedirects: 0 })).status()).toBe(200);
    expect((await request.get('/', { maxRedirects: 0 })).status()).toBe(200);
  });
});
