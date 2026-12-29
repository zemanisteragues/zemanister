const origin = 'https://vimanyusharma.com/';
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// Keep month-only dates free of an implied first day of the month.
export function milestoneDate(date) {
  return (date.length === 7 ? month : day).format(new Date(date));
}

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

export function ownerHtml({ owner }) {
  return `<div class="boot-owner" id="boot-owner">
    <span class="badge" aria-hidden="true">${escape(owner.initials)}</span>
    <span class="boot-who"><span class="boot-name">${escape(owner.name)}</span>
      <span class="boot-role">${escape(owner.role)}</span></span>
  </div>
  <p class="boot-tagline" id="boot-tagline">${escape(owner.tagline)}</p>
  <nav class="boot-nav" aria-label="Portfolio"><a href="./projects/">Projects</a>
    <a href="./resume/">Résumé</a><a href="./portfolio/#contact">Contact</a></nav>`;
}

export function siteHead({ site, owner, contact, experience }, verification = '') {
  const image = origin + 'preview.jpg';
  const alt = 'Zemanister start screen with a small rover on a moon base under a large planet';
  const title = escape(site.title);
  const summary = escape(site.description);
  const current = experience.filter(item => item.current);
  const person = {
    '@type': 'Person', '@id': origin + '#person', name: owner.name, url: origin,
    jobTitle: current.map(item => item.title),
    worksFor: current.map(item => ({ '@type': 'Organization', name: item.org })),
    sameAs: contact.filter(item => ['linkedin','github'].includes(item.id)).map(item => item.href),
  };
  const schema = { '@context': 'https://schema.org', '@graph': [
    person, { '@type': 'WebSite', '@id': origin + '#website', url: origin, name: site.worldName, author: { '@id': person['@id'] } },
  ] };
  return `<title>${title}</title>
    <meta name="description" content="${summary}">
    <link rel="canonical" href="${origin}">
    ${verification ? `<meta name="google-site-verification" content="${escape(verification)}">` : ''}
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="${escape(site.worldName)}">
    <meta property="og:url" content="${origin}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${summary}">
    <meta property="og:image" content="${image}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:image:alt" content="${alt}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${summary}">
    <meta name="twitter:image" content="${image}">
    <meta name="twitter:image:alt" content="${alt}">
    <script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`;
}

export function sitemap(pages) {
  const paths = ['index.html', ...pages.keys()].filter(file => file.endsWith('index.html'));
  const urls = paths.map(file => `  <url><loc>${origin}${file.slice(0,-10)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>\n`;
}
