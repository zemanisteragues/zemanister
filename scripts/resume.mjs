// Both résumé formats feature one named milestone for each selected project.
export function resumeData({ owner, experience, contact, projects, skills }) {
  return {
    name: owner.name,
    role: owner.role,
    experience,
    contact: contact.filter(({ id }) => ['email', 'linkedin', 'github'].includes(id)).map(({ href }) => ({
      href,
      text: href.replace(/^(?:mailto:|https:\/\/(?:www\.)?)/, '').replace(/\/$/, ''),
    })),
    projects: projects.flatMap(project => {
      const item = project.milestones.find(milestone => milestone.resumeLabel);
      return item ? [{ ...project, highlight: `${item.resumeLabel} · ${project.year}` }] : [];
    }),
    skills,
  };
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => value.replace(/[&<>"']/g, (char) => entities[char]);
const link = (text, href) => /^(?:https:\/\/|mailto:)/.test(href)
  ? `<a href="${esc(href)}">${esc(text)}</a>` : esc(text);

export function resumeHtml(content) {
  const { name, role, experience, contact, projects, skills } = resumeData(content);
  const origin = 'https://vimanyusharma.com/';
  const canonical = origin + 'resume/';
  const description = esc(`${name}’s résumé covers work at dwll.ai and NVIDIA, developer tools and systems projects. Download a one-page PDF.`);
  const title = esc(`${name} | Software engineering résumé`);
  const alt = 'A rover on a moon base under a large planet on the start screen of Zemanister.';
  const current = experience.filter(item => item.current);
  const schema = {
    '@context': 'https://schema.org', '@type': 'ProfilePage', '@id': canonical + '#page', url: canonical,
    mainEntity: {
      '@type': 'Person', '@id': origin + '#person', name, url: origin,
      jobTitle: current.map(({ title }) => title),
      worksFor: current.map(({ org }) => ({ '@type': 'Organization', name: org })),
      sameAs: contact.filter(({ href }) => href.startsWith('https://')).map(({ href }) => href),
    },
  };
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${canonical}">
  <link rel="icon" href="../favicon.svg" type="image/svg+xml">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(content.site.worldName)}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${origin}preview.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${alt}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${origin}preview.jpg">
  <meta name="twitter:image:alt" content="${alt}">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>
  <style>
    * { box-sizing:border-box }
    body { margin:0; font:1rem/1.55 system-ui,sans-serif; background:#fff; color:#314259; overflow-wrap:anywhere }
    nav,main { width:min(92%,52rem); margin:auto }
    nav, address, h3 { display:flex; align-items:baseline; justify-content:space-between; gap:.4rem 1rem; flex-wrap:wrap }
    nav { padding:1rem 0; border-bottom:3px solid #08716c }
    a { color:#006762; text-underline-offset:.2em }
    a:hover { text-decoration-thickness:.15em }
    a:focus-visible { outline:3px solid #a4420c; outline-offset:3px }
    nav a { padding:.65rem 0; font-weight:650 }
    .download { background:#006762; color:white; border-radius:.5rem; padding:.65rem 1rem; text-decoration:none }
    main { padding:2rem 0 4rem }
    h1,h3,dt { margin:0; color:#15253e }
    h1 { font-size:clamp(2.25rem,7vw,3.4rem); line-height:1.1; letter-spacing:-.04em }
    .role { font-size:1.16rem; font-weight:500; margin:.6rem 0 }
    address { font-size:.9rem; font-style:normal; justify-content:flex-start }
    address a { padding:.6rem 0 }
    h2 { margin:2rem 0 1rem; color:#006762; font-size:.92rem; text-transform:uppercase;
      letter-spacing:.12em; padding-bottom:.4rem; border-bottom:1px solid #bdcccc }
    h3 { font-size:1.13rem; line-height:1.35 }
    .period { font-size:.9rem; font-weight:500; color:#526078 }
    p,dd { margin:.25rem 0 1.25rem }
    dt { font-weight:650 }
    @media (min-width:40rem) {
      dl { display:grid; grid-template-columns:11rem 1fr; gap:.6rem 1rem }
      dd { margin:0 }
    }
    @media print {
      nav { display:none }
      main { padding:0; width:100% }
      body { font-size:10pt }
      h1 { font-size:26pt }
      h2 { margin:1em 0 .5em }
      h3 { font-size:11pt }
      address,.period { font-size:9pt }
      p { margin:.1em 0 .7em }
      article { break-inside:avoid }
    }
  </style>
</head>
<body>
<nav aria-label="Résumé">
  <a href="../portfolio/">Portfolio</a>
  <a class="download" href="../Vimanyu-Sharma-Resume.pdf" download>Download PDF</a>
</nav>
<main id="main">
  <header>
    <h1>${esc(name)}</h1>
    <p class="role">${esc(role)}</p>
    <address id="contact">${contact.map(({ text, href }) => link(text, href)).join('\n')}</address>
  </header>
  <section>
    <h2>Experience</h2>
    ${experience.map(({ title, org, period, note }) => `<article>
      <h3><span>${esc(title)} · ${esc(org)}</span><span class="period">${esc(period)}</span></h3>
      <p>${esc(note)}</p>
    </article>`).join('\n')}
  </section>
  <section>
    <h2>Selected projects</h2>
    ${projects.map(({ title, kicker, links, summary, highlight }) => `<article>
      <h3><span>${link(title, links[0].href)} · ${esc(kicker)}</span><span class="period">${esc(highlight)}</span></h3>
      <p>${esc(summary)}</p>
    </article>`).join('\n')}
  </section>
  <section>
    <h2>Technical skills</h2>
    <dl>${skills.map(({ title, items }) => `<dt>${esc(title)}</dt><dd>${esc(items.join(', '))}</dd>`).join('\n')}</dl>
  </section>
</main>
</body>
</html>`;
}
