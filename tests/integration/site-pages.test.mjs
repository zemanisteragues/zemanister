/** Inspect the documents a crawler or a reader without JavaScript receives. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'parse5';
import { runnerImport } from 'vite';
import { staticPages } from '../../scripts/portfolio.mjs';
import { notes } from '../../scripts/project-notes.mjs';
import { resumeData, resumeHtml } from '../../scripts/resume.mjs';
import { ownerHtml, siteHead } from '../../scripts/site.mjs';

const { module: { CONTENT } } = await runnerImport('./src/content.ts', { configFile: false });
const root = 'https://vimanyusharma.com/';
const pages = new Map();
for (const [path, source] of staticPages(CONTENT)) pages.set(path.replace(/index\.html$/, ''), parse(source));
pages.set('resume/', parse(resumeHtml(CONTENT)));

const attr = (node, key) => node.attrs.find(a => a.name === key)?.value;
const text = node => node.value ?? node.childNodes.map(text).join('');
const all = (node, tag) => (node.childNodes ?? []).flatMap(child =>
  child.tagName === tag ? [child] : all(child, tag));
const schema = doc => JSON.parse(text(all(doc, 'script').find(node => attr(node, 'type') === 'application/ld+json')));
const links = (doc, path) => all(doc, 'a').map(a => new URL(attr(a, 'href'), root + path).href);

test('the website, articles, profile and résumé identify one author and only personal social profiles', () => {
  const graph = schema(parse(siteHead(CONTENT)))['@graph'];
  const person = graph.find(node => node['@type'] === 'Person');
  const profiles = CONTENT.contact.filter(c => ['github', 'linkedin'].includes(c.id)).map(c => c.href);
  assert.equal(person['@id'], root + '#person');
  assert.equal(graph.find(node => node['@type'] === 'WebSite').author['@id'], person['@id']);
  assert.deepEqual(person.sameAs, profiles);
  for (const [path, doc] of pages) {
    const data = schema(doc);
    const author = path === 'resume/' ? data.mainEntity : data.author;
    assert.equal(author['@type'], 'Person', path);
    assert.equal(author['@id'], person['@id'], path);
    assert.equal(author.name, CONTENT.owner.name, path);
    assert.deepEqual(author.sameAs, profiles, path);
    if (data['@type'] === 'ProfilePage') assert.equal(data.mainEntity['@id'], person['@id'], path);
  }
});

test('the project directory lists the same projects in the same order in headings, JSON-LD and case studies', () => {
  const directory = pages.get('projects/');
  const items = schema(directory).mainEntity.itemListElement;
  const headings = all(directory, 'h2').flatMap(h => all(h, 'a'));
  const published = CONTENT.projects.filter(project => notes[project.id]);
  assert.deepEqual(headings.map(text), published.map(project => project.title));
  assert.equal(items.length, CONTENT.projects.length);
  for (const [i, { id, title, links, tags }] of CONTENT.projects.entries()) {
    const item = items[i];
    assert.equal(item.position, i + 1);
    assert.equal(item.name, title);
    if (!notes[id]) continue;
    const path = 'projects/' + id + '/';
    assert.equal(item.url, root + path);
    assert.equal(new URL(attr(headings.find(a => text(a) === title), 'href'), root + 'projects/').href, item.url);
    const article = schema(pages.get(path));
    assert.equal(article['@type'], 'Article');
    assert.equal(article.url, item.url);
    assert.equal(article.headline, title);
    assert.equal(article.about.url, links[0].href);
    assert.deepEqual(article.keywords, tags);
  }
});

test('project demos resolve on their product sites, with the dwll tour available before its external link', () => {
  for (const project of CONTENT.projects) {
    const { id } = project;
    if (!notes[id]) continue;
    const { related, demo } = notes[id];
    const path = 'projects/' + id + '/';
    const destinations = links(pages.get(path), path);
    if (related) {
      assert.ok(pages.has('projects/' + related + '/'), id);
      assert.ok(destinations.includes(root + 'projects/' + related + '/'), id);
    }
    if (demo) assert.ok(destinations.includes(new URL(demo[1], project.links[0].href).href), id);
  }
  for (const path of ['portfolio/', 'projects/', 'projects/dwll/']) {
    // "Now" and "Contact" also link to dwll.ai. Check only the project's actions.
    const tour = all(pages.get(path), 'a').find(a => new URL(attr(a, 'href'), root + path).href === root + '?for=recruiter');
    assert.ok(tour, path);
    const actions = links(tour.parentNode, path);
    assert.equal(actions[0], root + '?for=recruiter', path);
    assert.ok(actions.includes('https://dwll.ai/'), path);
  }
});

test('the Hive preview uses the published editor screenshot and its intrinsic dimensions', () => {
  const doc = pages.get('projects/hive/');
  const image = all(doc, 'img').find(img => attr(img, 'src').endsWith('/hive-editor.png'));
  const url = new URL(attr(image, 'src'), root + 'projects/hive/');
  assert.equal(url.href, root + 'hive-editor.png');
  const png = readFileSync(new URL('../../public/hive-editor.png', import.meta.url));
  const meta = Object.fromEntries(all(doc, 'meta').map(node => [attr(node, 'property') ?? attr(node, 'name'), attr(node, 'content')]));
  assert.equal(schema(doc).image, url.href);
  assert.equal(meta['og:image'], url.href);
  assert.equal(meta['twitter:image'], url.href);
  for (const [key, offset] of [['width', 16], ['height', 20]]) {
    const dimension = String(png.readUInt32BE(offset));
    assert.equal(attr(image, key), dimension);
    assert.equal(meta['og:image:' + key], dimension);
  }
});

test('each published story link reaches its own chapter and drafts or empty chapters stay out', () => {
  const destinations = links(pages.get('portfolio/'), 'portfolio/');
  const sections = all(pages.get('about/'), 'section');
  for (const [id, chapter] of Object.entries(CONTENT.chapters)) {
    const published = !chapter.placeholder && chapter.cards.length > 0;
    const section = sections.find(node => attr(node, 'id') === id);
    assert.equal(destinations.includes(root + 'about/#' + id), published, id);
    assert.equal(Boolean(section), published, id);
    if (!published) continue;
    assert.equal(text(all(section, 'h2')[0]), chapter.title);
    assert.deepEqual(all(section, 'h3').map(text), chapter.cards.map(card => card.title));
    for (const card of chapter.cards) assert.ok(text(section).includes(card.body), id);
  }
});

test('the résumé and PDF data select only highlighted work and preserve each project destination', () => {
  const selected = CONTENT.projects.filter(project => project.milestones.some(item => item.resumeLabel));
  const data = resumeData(CONTENT);
  assert.deepEqual(data.projects.map(item => item.id), selected.map(item => item.id));
  const doc = pages.get('resume/');
  const projects = all(doc, 'article').filter(node => all(node, 'a').length);
  assert.equal(projects.length, selected.length);
  for (const [i, project] of selected.entries()) {
    const article = projects[i];
    const [link] = all(article, 'a');
    assert.equal(text(link), project.title);
    assert.equal(attr(link, 'href'), project.links[0].href);
    assert.ok(text(article).includes(project.summary));
    assert.ok(text(article).includes(project.milestones.find(item => item.resumeLabel).resumeLabel));
  }
  const download = all(doc, 'a').find(link => attr(link, 'download') !== undefined);
  assert.equal(new URL(attr(download, 'href'), root + 'resume/').pathname, '/Vimanyu-Sharma-Resume.pdf');
});

test('editorial punctuation and literal markup survive the HTML and JSON-LD round trip', () => {
  const content = structuredClone(CONTENT);
  const name = 'Editor & "Builder" <draft> </script>';
  content.owner.name = name;
  content.site.title = name;
  const home = parse(siteHead(content) + ownerHtml(content));
  assert.equal(text(all(home, 'title')[0]), name);
  assert.ok(text(all(home, 'body')[0]).includes(name));
  assert.equal(schema(home)['@graph'].find(node => node['@type'] === 'Person').name, name);
  for (const html of [staticPages(content).get('portfolio/index.html'), resumeHtml(content)]) {
    const doc = parse(html);
    assert.equal(text(all(doc, 'h1')[0]), name);
    const data = schema(doc);
    assert.equal((data.author ?? data.mainEntity).name, name);
  }
});
