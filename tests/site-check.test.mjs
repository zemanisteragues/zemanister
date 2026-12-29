import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { runnerImport } from 'vite';
import { checkSite, externalStatus } from '../scripts/check-site.mjs';
import { staticPages } from '../scripts/portfolio.mjs';
import { resumeData, resumeHtml } from '../scripts/resume.mjs';
import { ownerHtml, siteHead, sitemap } from '../scripts/site.mjs';

test('estimated project milestones keep month precision across all four quarters of 2026', async () => {
  const { module: { CONTENT } } = await runnerImport('./src/content.ts', { configFile: false });
  const projects = new Map(CONTENT.projects.map(project => [project.id, project]));
  const dwll = projects.get('dwll');
  assert.equal(dwll.year, 'Dec 2024 – Present');
  assert.deepEqual(dwll.milestones.slice(0, 2).map(item => item.date), ['2024-12', '2026-12-14']);

  const quarters = new Set();
  const monthName = date => new Date(date).toLocaleString('en', { month: 'short', timeZone: 'UTC' });
  for (const id of ['zippo', 'cheeta', 'snake', 'hive', 'goat', 'relay', 'platypus', 'stackwright']) {
    const { year, milestones } = projects.get(id);
    for (const { date } of milestones) {
      assert.match(date, /^2026-(0[1-9]|1[0-2])$/, id);
      quarters.add(Math.ceil(Number(date.slice(5)) / 3));
    }
    assert.match(year, /^[A-Z][a-z]+–[A-Z][a-z]+ 2026$/, id);
    assert.doesNotMatch(year, /\b\d{1,2}\b/, id);
    const first = monthName(milestones[0].date);
    const last = monthName(milestones.at(-1).date);
    assert.ok(year.includes('2026') && year.includes(first) && year.indexOf(last) >= year.indexOf(first), id);
  }
  assert.deepEqual(quarters, new Set([1, 2, 3, 4]));
});

test('the project directory, case studies and résumé use the dated project milestones', async () => {
  const { module: { CONTENT } } = await runnerImport('./src/content.ts', { configFile: false });
  const pages = staticPages(CONTENT);
  const directory = pages.get('projects/index.html');
  const portfolio = pages.get('portfolio/index.html');
  const resume = resumeHtml(CONTENT);
  assert.doesNotMatch([directory, portfolio, resume].join(''), /\b(Ongoing|Approx|Approximate)\b/i);
  const email = CONTENT.contact.find(item => item.id === 'email');
  assert.equal(email.href, 'mailto:' + email.handle);
  for (const html of [...pages.values(), resume]) {
    assert.ok(html.includes(`href="${email.href}"`));
    assert.ok(html.includes('>' + email.handle + '<') || html.includes(' ' + email.handle + '<'));
  }
  for (const { id, year, milestones } of CONTENT.projects) {
    assert.match(year, /\d{4}/);
    assert.ok(portfolio.includes(year));
    assert.ok(milestones.length > 0, id);
    assert.ok(milestones.filter(item => item.resumeLabel).length <= 1, id);
    const article = pages.get('projects/' + id + '/index.html');
    const dates = milestones.map(item => item.date);
    assert.deepEqual(dates, dates.slice().sort(), id);
    const times = [...article.matchAll(/<time\b[^>]*datetime="([^"]+)"[^>]*>(.*?)<\/time>/gs)];
    assert.deepEqual(times.map(match => match[1]), dates, id);
    for (const [, date, text] of times) {
      if (date.length === 7) assert.doesNotMatch(text, /\b\d{1,2}\b/, id);
    }
    for (const { date } of milestones) {
      assert.match(date, /^\d{4}-\d{2}(-\d{2})?$/);
      assert.ok(new Date(date).toISOString().startsWith(date));
      assert.ok(directory.includes(`datetime="${date}"`));
    }
  }
  const { projects } = resumeData(CONTENT);
  assert.ok(projects.length > 0);
  for (const { id, highlight } of projects) {
    const source = CONTENT.projects.find(project => project.id === id);
    assert.ok(highlight.includes(source.year), id);
    assert.ok(resume.includes(highlight), id);
  }
});

test('the dated roles remain current on the résumé and in the home page structured data', async () => {
  const { module: { CONTENT } } = await runnerImport('./src/content.ts', { configFile: false });
  const current = CONTENT.experience.filter(job => job.current);
  const schema = html => JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  const home = schema(siteHead(CONTENT))['@graph'].find(node => node['@type'] === 'Person');
  const resume = resumeHtml(CONTENT);
  for (const profile of [home, schema(resume).mainEntity]) {
    assert.deepEqual(profile.worksFor.map(org => org.name), current.map(job => job.org));
    assert.deepEqual(profile.jobTitle, current.map(job => job.title));
  }
  for (const job of current) assert.ok(resume.includes(job.period));
});

test('offline SEO check catches regressions in the published HTML without a running server', async t => {
  const { module: { CONTENT } } = await runnerImport('./src/content.ts', { configFile: false });
  const directory = mkdtempSync(join(tmpdir(), 'portfolio-check-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const files = staticPages(CONTENT);
  files.set('resume/index.html', resumeHtml(CONTENT));
  files.set('sitemap.xml', sitemap(files));
  files.set('index.html', `<head>${siteHead(CONTENT)}</head><body><h1>Portfolio</h1>${ownerHtml(CONTENT)}
    <a href="./portfolio/">Read</a><noscript><h1>Fallback</h1></noscript></body>`);
  for (const file of ['404.html', 'robots.txt']) files.set(file, readFileSync('public/' + file, 'utf8'));
  for (const file of ['preview.jpg', 'hive-editor.png', 'favicon.svg', 'Vimanyu-Sharma-Resume.pdf']) files.set(file, 'asset');
  for (const [file, data] of files) {
    const path = join(directory, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
  }
  const run = () => checkSite(directory, CONTENT);
  assert.equal(run().pages, 6 + CONTENT.projects.length);
  for (const [path, from, to, error] of [
    ['index.html', '<h1>', '<h1>Other</h1><h1>', /one non-empty H1/],
    ['index.html', '</body>', '<a href="about/#missing">About</a></body>', /broken anchor/],
    ['index.html', '</body>', '<p>Still to come</p></body>', /draft copy/],
    ['portfolio/index.html', 'rel="canonical"', 'rel="other"', /expected canonical/],
    ['resume/index.html', 'application/ld+json', 'text/plain', /JSON-LD/],
    ['sitemap.xml', '/projects/', '/missing/', /Sitemap/],
    ['preview.jpg', 'asset', '', /empty target/],
  ]) {
    writeFileSync(join(directory, path), files.get(path).replace(from, to));
    assert.throws(run, error);
    writeFileSync(join(directory, path), files.get(path));
  }
});

test('external checks distinguish missing pages from blocked or inconclusive requests', async () => {
  const href = 'https://github.com/example';
  for (const [status, result] of [[200, 'ok'], [404, 'broken'], [403, 'unverified'], [999, 'unverified']]) {
    const request = async () => ({ status, ok: status === 200 });
    assert.ok((await externalStatus(href, request)).startsWith(result));
  }
  const timeout = async () => { throw new DOMException('Timed out', 'TimeoutError'); };
  assert.match(await externalStatus(href, timeout), /unverified.*Timeout/);
  const request = async () => ({ ok: true, status: 200 });
  assert.match(await externalStatus('http://localhost/', request), /outside public link list/);
});
