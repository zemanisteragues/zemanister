import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { parse } from 'parse5';
import { runnerImport } from 'vite';

const origin = 'https://vimanyusharma.com';

// Offline by default. --external reports availability separately.
function inspectHtml(source, url) {
  const ids = new Set(), links = new Set(), refs = [], meta = new Map(), schemas = [];
  const titles = [], headings = [], canonical = [];
  const check = (ok, message) => assert.ok(ok, `${url.pathname} ${message}`);
  function visit(node, visible = true) {
    if (node.nodeName === '#text') return visible ? node.value : '';
    const tag = node.tagName;
    const attrs = Object.fromEntries((node.attrs ?? []).map(({ name, value }) => [name, value]));
    // Parse noscript to validate its links without counting the fallback heading twice.
    visible &&= !['head', 'script', 'style', 'noscript'].includes(tag) && !('hidden' in attrs) &&
      attrs['aria-hidden'] !== 'true' && !/(?:display:\s*none|visibility:\s*hidden)/i.test(attrs.style);
    const text = (node.childNodes ?? []).map(child => visit(child, visible)).join(' ').replace(/\s+/g, ' ').trim();
    if (attrs.id) {
      check(!ids.has(attrs.id), `has duplicate id "${attrs.id}"`);
      ids.add(attrs.id);
    }
    if (tag === 'h1' && visible) headings.push(text);
    if (tag === 'title') titles.push(node.childNodes[0]?.value.trim());
    if (tag === 'link' && attrs.rel === 'canonical') canonical.push(attrs.href);
    if (tag === 'meta') {
      const key = attrs.name ?? attrs.property;
      if (key) {
        check(!meta.has(key), `has duplicate ${key}`);
        meta.set(key, attrs.content?.trim());
      }
    }
    if (tag === 'script' && attrs.type === 'application/ld+json') {
      try { schemas.push(JSON.parse(node.childNodes[0]?.value)); }
      catch { check(false, 'has invalid JSON-LD'); }
    }
    if (tag === 'a') check(attrs.href?.trim(), 'has an empty anchor destination');
    if (tag === 'img') check(attrs.src && 'alt' in attrs, 'has an image without src or alt');
    for (const ref of [attrs.href, attrs.src, attrs.poster]) {
      if (ref === undefined) continue;
      const to = new URL(ref, url);
      check(!to.username && !to.password && ['https:', 'mailto:', 'tel:'].includes(to.protocol), `invalid link ${ref}`);
      refs.push(to);
      if (tag === 'a' && visible && (text || attrs['aria-label'])) links.add(to.href);
    }
    return text;
  }
  const text = visit(parse(source, { scriptingEnabled: false }));
  check(headings.length === 1 && headings[0], 'needs one non-empty H1 outside the fallback');
  check(!/\b(?:placeholder|still to come|still to be written|lorem ipsum)\b/i.test(text), 'contains draft copy');
  const requireLink = (path) => check(links.has(new URL(path, url).href), `missing visible link to ${path}`);
  return { url, ids, refs, meta, headings, schemas, canonical, titles, text, check, requireLink };
}

function checkMetadata(page, owner, titles, descriptions) {
  const { url, meta, canonical, schemas, check } = page;
  const title = page.titles[0], description = meta.get('description');
  check(page.titles.length === 1 && title && !titles.has(title), 'needs a unique title');
  check(description && !descriptions.has(description), 'needs a unique description');
  titles.add(title);
  descriptions.add(description);
  check(!/\b(?:noindex|none)\b/i.test(meta.get('robots')), 'is unexpectedly noindex');
  check(canonical.length === 1 && canonical[0] === url.href, `expected canonical ${url.href}`);
  check(meta.get('og:url') === url.href && meta.get('og:type') && meta.get('twitter:card'), 'missing sharing metadata');
  for (const prefix of ['og', 'twitter']) {
    check(meta.get(`${prefix}:title`) === title && meta.get(`${prefix}:description`) === description,
      `incorrect ${prefix} title or description`);
    const image = meta.get(`${prefix}:image`);
    check(image?.startsWith(`${url.origin}/`) && meta.get(`${prefix}:image:alt`), `invalid ${prefix} preview image`);
    page.refs.push(new URL(image));
  }
  check(schemas.length && schemas.every(item => item?.['@context'] === 'https://schema.org'), 'missing schema.org JSON-LD');
  const nodes = schemas.flatMap(item => item['@graph'] ?? item);
  check(nodes.some(item => item?.['@type'] && item.url === url.href), 'JSON-LD does not identify this page');
  if (url.pathname === '/') {
    check(page.text.includes(owner.name) && title.includes(owner.name), 'owner missing from title or initial HTML');
    check(nodes.some(item => item['@type'] === 'Person' && item.name === owner.name), 'missing owner Person schema');
    check(nodes.some(item => item['@type'] === 'WebSite'), 'missing WebSite schema');
  }
}

/** Validate against the output inventory, never against a network. */
export function checkSite(directory, content) {
  const files = new Set(readdirSync(directory, { recursive: true }).map(file => file.split(sep).join('/')));
  const read = file => readFileSync(join(directory, file), 'utf8');
  const pages = new Map(), external = new Set(), titles = new Set(), descriptions = new Set();
  for (const file of files) {
    if (!file.endsWith('.html')) continue;
    const url = new URL(file.replace(/(^|\/)index\.html$/, '$1'), origin);
    const page = inspectHtml(read(file), url);
    pages.set(url.pathname, page);
    if (file === '404.html') {
      page.check(/\bnoindex\b/i.test(page.meta.get('robots')), 'should be noindex');
      page.requireLink('/portfolio/');
    } else {
      checkMetadata(page, content.owner, titles, descriptions);
    }
  }
  const get = path => {
    assert.ok(pages.has(path), `Missing HTML at ${path}`);
    return pages.get(path);
  };
  get('/404.html');
  for (const path of ['/portfolio/', '/projects/', '/resume/', '/portfolio/#contact']) get('/').requireLink(path);
  for (const path of ['/about/', '/experience/', '/resume/', '/', '#contact']) get('/portfolio/').requireLink(path);
  for (const { href } of content.contact) get('/portfolio/').requireLink(href);
  for (const project of content.projects) {
    const path = `/projects/${project.id}/`;
    get('/projects/').requireLink(path);
    get('/portfolio/').requireLink(path);
    const detail = get(path);
    detail.check(detail.headings[0] === project.title, 'project title missing from H1');
    for (const { href } of project.links) detail.requireLink(href);
  }
  get('/resume/').requireLink('/Vimanyu-Sharma-Resume.pdf');

  let checked = 0;
  for (const { check, refs } of pages.values()) {
    for (const url of refs) {
      if (url.protocol !== 'https:') continue;
      if (url.origin !== origin) {
        url.hash = '';
        external.add(url.href);
        continue;
      }
      const file = decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith('/') ? 'index.html' : '');
      const stat = files.has(file) && statSync(join(directory, file));
      check(stat && stat.isFile() && stat.size, `missing or empty target ${url.pathname}`);
      if (url.hash) {
        const target = pages.get(url.pathname.replace(/\/index\.html$/, '/'));
        check(target?.ids.has(decodeURIComponent(url.hash.slice(1))), `broken anchor ${url.pathname}${url.hash}`);
      }
      checked++;
    }
  }
  const sitemap = read('sitemap.xml');
  assert.match(sitemap, /<urlset\b[^>]*sitemaps\.org\/schemas\/sitemap\/0\.9[^>]*>[\s\S]*<\/urlset>/);
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1].trim());
  const expected = [...pages.keys()].filter(path => path !== '/404.html').map(path => origin + path);
  assert.deepEqual(listed.sort(), expected.sort(), 'Sitemap must contain each indexable URL once');
  const robots = read('robots.txt');
  assert.match(robots, /^User-agent:\s*\*\s*$/im);
  assert.ok(robots.split(/\r?\n/).includes(`Sitemap: ${origin}/sitemap.xml`), 'robots.txt should link to the sitemap');
  assert.doesNotMatch(robots, /^Disallow:[ \t]*\/[ \t]*$/im, 'robots.txt blocks crawling');
  return { pages: expected.length, checked, external };
}

// Limit the opt-in check to published destinations. Never follow redirects to other hosts.
export async function externalStatus(href, request = fetch) {
  const url = new URL(href);
  const known = /^(?:github\.com|www\.linkedin\.com|dwll\.ai|[a-z0-9-]+\.vimanyusharma\.com)$/;
  if (!known.test(url.host) || url.protocol !== 'https:' || url.username || url.password || url.search) {
    return 'unverified (outside public link list)';
  }
  try {
    const response = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(6000) });
    await response.body?.cancel();
    if (response.ok) return `ok (${response.status})`;
    if ([404, 410].includes(response.status)) return `broken (${response.status})`;
    return `unverified (HTTP ${response.status})`;
  } catch (error) {
    return `unverified (${error.cause?.code ?? error.name})`;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { external: { type: 'boolean' } } });
  assert.equal(positionals.length, 1, 'Usage: node scripts/check-site.mjs dist [--external]');
  const { module: { CONTENT } } = await runnerImport('./src/content.ts', { configFile: false });
  const { pages, checked, external } = checkSite(positionals[0], CONTENT);
  console.log(`Verified ${pages} indexable pages, the 404 page, sitemap, robots.txt and ${checked} local references.`);
  if (values.external) {
    console.log('External checks are advisory. Responses can vary by network or reject automated clients.');
    const targets = [...external].slice(0, 32);
    for (let i = 0; i < targets.length; i += 4) {
      await Promise.all(targets.slice(i, i + 4).map(async href => console.log(await externalStatus(href), href)));
    }
    if (targets.length < external.size) console.warn(`Skipped ${external.size - targets.length} links beyond the limit of 32.`);
  }
}
