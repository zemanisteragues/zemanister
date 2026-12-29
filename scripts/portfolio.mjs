import { notes } from './project-notes.mjs';
import { milestoneDate } from './site.mjs';

// The written pages are static documents, independent of the 3D app and its assets.
const origin = 'https://vimanyusharma.com/';
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => value.replace(/[&<>"']/g, (char) => entities[char]);
const render = (items, template) => items.map(template).join('\n');
const accent = (color) => /^#[\da-f]{6}$/i.test(color) ? ` style="--accent:${color}"` : '';
const rootOf = (path) => '../'.repeat(path.split('/').length - 1);

function link({ href, label, handle }) {
  const text = handle ? `<strong>${escape(label)}</strong> ${escape(handle)}` : escape(label);
  if (!/^(?:https?:|mailto:|tel:|[./#?])/i.test(href)) return text;
  return `<a href="${escape(href)}">${text}</a>`;
}

function page({ site, owner, contact }, path, {
  title, description, body, schema, gameHref = rootOf(path), image = 'preview.jpg',
  imageAlt = 'A rover on a moon base under a large planet on the start screen of Zemanister.',
}) {
  const root = rootOf(path);
  const url = origin + path;
  const navigation = path === 'portfolio/'
    ? [['#projects', 'Projects'], ['#skills', 'Skills'], ['#experience', 'Experience'], ['#stories', 'Stories']]
    : [['portfolio/', 'Portfolio'], ['projects/', 'Projects'], ['experience/', 'Experience'], ['about/', 'About']];
  const author = {
    '@type': 'Person', '@id': origin + '#person', name: owner.name, url: origin,
    sameAs: contact.filter(({ id }) => id === 'github' || id === 'linkedin').map(({ href }) => href),
  };
  const data = {
    '@context': 'https://schema.org', '@id': url + '#page', url, name: title, description, inLanguage: 'en',
    author, ...schema,
  };
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)}</title>
  <meta name="description" content="${escape(description)}">
  <meta name="theme-color" content="#04061a">
  <link rel="canonical" href="${escape(url)}">
  <link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
  <meta property="og:type" content="${schema['@type'] === 'Article' ? 'article' : 'website'}">
  <meta property="og:site_name" content="${escape(site.worldName)}">
  <meta property="og:url" content="${escape(url)}">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:image" content="${origin}${image}">
  <meta property="og:image:width" content="${image === 'preview.jpg' ? 1200 : 1410}">
  <meta property="og:image:height" content="${image === 'preview.jpg' ? 630 : 910}">
  <meta property="og:image:alt" content="${escape(imageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escape(title)}">
  <meta name="twitter:description" content="${escape(description)}">
  <meta name="twitter:image" content="${origin}${image}">
  <meta name="twitter:image:alt" content="${escape(imageAlt)}">
  <script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>
  <style>${styles}</style>
</head>
<body id="top">
  <a class="skip" href="#main">Skip to content</a>
  <header><nav aria-label="Portfolio">
    <a class="brand" href="${root}portfolio/">${escape(site.worldName)}</a>
    ${render(navigation, ([to, label]) => `<a href="${to.startsWith('#') ? to : root + to}"${path === to ? ' aria-current="page"' : ''}>${label}</a>`)}
    <a href="#contact">Contact</a>
    <a class="play" href="${escape(gameHref)}">Enter 3D world</a>
  </nav></header>
  <main id="main" tabindex="-1">
    ${body}
    <section id="contact">
      <h2>Contact ${escape(owner.name)}</h2>
      <div class="grid">${render(contact, link)}</div>
    </section>
  </main>
  <footer><a href="${root}resume/">Résumé</a><a href="#top">Back to top ↑</a></footer>
</body>
</html>`;
}

// A new project can be published in the directory before it has its own case study.
function projectTitle({ id, title }) {
  return notes[id] ? `<a href="../projects/${escape(id)}/">${escape(title)}</a>` : escape(title);
}

function projectLinks({ id, links }, root = '../') {
  const tour = id === 'dwll' ? `<a href="${root}?for=recruiter">Try home matching on the 3D tour</a>` : '';
  return tour + render(links, link);
}

function timeline({ title, milestones }) {
  return `<ol class="timeline" aria-label="${escape(title)} milestones">
    ${render(milestones, ({ date, label }) =>
      `<li><time datetime="${escape(date)}">${milestoneDate(date)}</time><span>${escape(label)}</span></li>`)}
  </ol>`;
}

function projectCard(project) {
  const { id, kicker, summary, year, tags } = project;
  return `<article id="project-${escape(id)}"${accent(project.accent)}>
    <p class="label">${escape(kicker)}</p>
    <h3>${projectTitle(project)}</h3>
    <p class="period">${escape(year)}</p>
    <p>${escape(summary)}</p>
    <p class="tags">${escape(tags.join(' · '))}</p>
    <div class="links">${projectLinks(project)}</div>
  </article>`;
}

function stories(content) {
  // The Moon and black hole refer back to the work and Now sections.
  return Object.entries(content.chapters).filter(([, chapter]) => !chapter.placeholder && chapter.cards.length);
}

/** @param {import('../src/content').PortfolioContent} content */
export function portfolioHtml(content, { gameHref = '../' } = {}) {
  const { owner, now, projects, skills } = content;
  const body = `<div class="hero">
    <div>
      <p class="label">${escape(owner.role)}</p>
      <h1>${escape(owner.name)}</h1>
      <p class="lead">${escape(owner.tagline)}</p>
      <div class="links">
        ${render(content.contact.filter(({ id }) => ['email', 'github', 'linkedin'].includes(id)),
          ({ href, label }) => link({ href, label }))}
        <a href="../resume/">Résumé</a><a href="../about/">About me</a>
      </div>
      ${render(owner.bio, (text) => `<p>${escape(text)}</p>`)}
    </div>
    ${now.placeholder ? '' : `<section id="now">
      <p class="label">Now${now.updated ? ` · ${escape(now.updated)}` : ''}</p>
      <h2>${escape(now.headline)}</h2>
      ${now.summary && now.summary !== owner.role ? `<p>${escape(now.summary)}</p>` : ''}
      ${render(now.cards, (card) => `<h3>${escape(card.title)}</h3><p>${escape(card.body)}</p>`)}
      ${now.link ? link(now.link) : ''}
    </section>`}
  </div>
  <section id="projects">
    <h2>Projects</h2><a href="../projects/">Browse the case studies</a>
    <div class="grid">${render(projects, projectCard)}</div>
  </section>
  <section id="skills">
    <h2>Skills</h2>
    <div class="grid">${render(skills, (group) => `<article>
      <h3>${escape(group.title)}</h3><p>${escape(group.items.join(' · '))}</p>
    </article>`)}</div>
  </section>
  <section id="experience">
    <h2>Experience</h2><a href="../experience/">Roles and technical work</a>
    <div class="grid">${render(content.experience, (job) => `<article>
      <p class="label">${escape(job.period)}</p><h3>${escape(job.title)}</h3><p>${escape(job.org)}</p>
    </article>`)}</div>
  </section>
  <section id="stories">
    <h2>Stories</h2>
    <div class="links">${render(stories(content), ([id, chapter]) =>
      `<a href="../about/#${escape(id)}">${escape(chapter.title)}</a>`)}</div>
  </section>`;
  return page(content, 'portfolio/', {
    title: `${owner.name} — Software projects and experience`,
    description: `${owner.role}. ${owner.tagline}`,
    schema: { '@type': 'WebPage', about: { '@id': origin + '#person' } },
    body, gameHref,
  });
}

function about(content) {
  const { owner } = content;
  const chapters = stories(content);
  return page(content, 'about/', {
    title: `About ${owner.name} — Software, sport and life`,
    description: `Meet ${owner.name}, cofounder and CTO at dwll.ai and software developer at NVIDIA. Read about growing up in India, swimming, football and life outside work.`,
    schema: { '@type': 'ProfilePage', mainEntity: { '@id': origin + '#person' } },
    body: `<div class="intro">
      <p class="label">About me</p><h1>${escape(owner.name)}</h1>
      ${render(owner.bio, (text) => `<p>${escape(text)}</p>`)}
      <div class="links">${render(chapters, ([id, chapter]) => `<a href="#${escape(id)}">${escape(chapter.title)}</a>`)}</div>
    </div>
    ${render(chapters, ([id, chapter]) => `<section class="story" id="${escape(id)}">
      <div><h2>${escape(chapter.title)}</h2><p class="lead">${escape(chapter.intro)}</p></div>
      <div>${render(chapter.cards, (card) => `<h3>${escape(card.title)}</h3>
        <p>${escape(card.body)} ${card.link ? link(card.link) : ''}</p>`)}</div>
    </section>`)}`,
  });
}

function experience(content) {
  const { owner, skills, projects } = content;
  return page(content, 'experience/', {
    title: `${owner.name} — Experience at dwll.ai and NVIDIA`,
    description: `Explore ${owner.name}’s roles at dwll.ai and NVIDIA and project examples using Rust, SwiftUI, TypeScript, WebAssembly and AI.`,
    schema: { '@type': 'WebPage', about: { '@id': origin + '#person' } },
    body: `<div class="intro">
      <p class="label">${escape(owner.name)}</p><h1>Experience</h1>
      <p class="lead">${escape(owner.role)}</p><a href="../resume/">View printable résumé</a>
    </div>
    <section><h2>Roles and background</h2>
      ${render(content.experience, (job) => `<div class="row">
        <div><p class="label">${escape(job.period)}</p><h3>${escape(job.title)}</h3></div>
        <div><strong>${escape(job.org)}</strong><p>${escape(job.note)}</p></div>
      </div>`)}
    </section>
    <section><h2>Engineering in practice</h2>
      ${render(skills.filter((group) => group.example), (group) => {
        const related = projects.filter(({ title }) => group.example.includes(title));
        return `<div class="row">
          <div><h3>${escape(group.title)}</h3><p class="tags">${escape(group.items.join(' · '))}</p></div>
          <div><p>${escape(group.example)}</p><div class="links">${render(related, projectTitle)}</div></div>
        </div>`;
      })}
    </section>`,
  });
}

function directory(content) {
  const { projects, owner } = content;
  return page(content, 'projects/', {
    title: `${owner.name} — Software projects and case studies`,
    description: `Explore developer tools, native Mac apps, infrastructure and AI projects by ${owner.name}, with hands-on examples and technical case studies.`,
    schema: {
      '@type': 'CollectionPage',
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: projects.map(({ id, title, links }, i) => ({
          '@type': 'ListItem', position: i + 1, name: title,
          url: notes[id] ? origin + `projects/${id}/` : links[0]?.href,
        })),
      },
    },
    body: `<div class="intro">
      <p class="label">${escape(owner.name)}</p><h1>Projects</h1>
      <p class="lead">Explore each project and its milestones.</p>
    </div>
    ${render(projects, (project) => `<section class="row"${accent(project.accent)}>
      <div>
        <p class="label">${escape(project.kicker)}</p><h2>${projectTitle(project)}</h2>
        ${timeline(project)}
      </div>
      <div>
        <p class="question">${escape(notes[project.id]?.question ?? project.summary)}</p>
        <p class="tags">${escape(project.tags.join(' · '))}</p>
        <div class="links">${projectLinks(project)}</div>
      </div>
    </section>`)}`,
  });
}

function caseStudy(content, project) {
  const { title, id, tags, links, kicker, summary, year } = project;
  const { question, description, sections, demo, related } = notes[id];
  const next = content.projects.find((other) => other.id === related);
  const image = id === 'hive' ? { image: 'hive-editor.png', imageAlt: 'Hive’s animation editor with the Orbit Buddy robot selected, its layers on the left and keyframes below.' } : null;
  return page(content, `projects/${id}/`, {
    title: `${title} — ${kicker} | ${content.owner.name}`, description, ...image,
    schema: {
      '@type': 'Article', headline: title, keywords: tags,
      about: { '@type': 'Thing', name: title, url: links[0]?.href },
      ...(image && { image: origin + image.image }),
    },
    body: `<div class="case"${accent(project.accent)}>
      <div class="intro">
        <a href="../">← All projects</a>
        <p class="label">${escape(kicker)} · ${escape(year)}</p>
        <h1>${escape(title)}</h1>
        <p class="lead">${escape(summary)}</p>
        <p class="tags">${escape(tags.join(' · '))}</p>
        <div class="links">
          ${projectLinks(project, '../../')}
          ${demo && links[0] ? link({ label: demo[0], href: new URL(demo[1], new URL(links[0].href, origin)).href }) : ''}
        </div>
      </div>
      ${image ? `<img src="../../${image.image}" alt="${image.imageAlt}" width="1410" height="910">` : ''}
      <section class="story milestones">
        <h2>Project timeline</h2>
        ${timeline(project)}
      </section>
      <div class="story">
        <div><p class="label">${escape(content.owner.name)}</p><h2>${escape(question)}</h2></div>
        <div>${render(sections, ([heading, text]) => `<h3>${escape(heading)}</h3><p>${escape(text)}</p>`)}</div>
      </div>
      ${next ? `<a href="../${escape(next.id)}/">Related project · ${escape(next.title)} →</a>` : ''}
    </div>`,
  });
}

/** @param {import('../src/content').PortfolioContent} content */
export function staticPages(content) {
  const pages = new Map([
    ['portfolio/index.html', portfolioHtml(content)],
    ['projects/index.html', directory(content)],
    ['about/index.html', about(content)],
    ['experience/index.html', experience(content)],
  ]);
  for (const project of content.projects) {
    if (!/^[a-z0-9-]+$/.test(project.id)) throw new Error(`Invalid project slug: ${project.id}`);
    if (notes[project.id]) pages.set(`projects/${project.id}/index.html`, caseStudy(content, project));
  }
  return pages;
}

const styles = `
* { box-sizing:border-box }
html { color-scheme:dark; scroll-padding-top:5rem; --accent:#35e0cf; --line:#35354f; --ink:#f3f1fb }
body { margin:0; font:1rem/1.6 system-ui,sans-serif; color:#d6d4e7; overflow-wrap:anywhere;
  background:radial-gradient(80% 36rem at 90% 0,#302154,transparent),#04061a }
nav,main,footer { width:min(66rem,92%); margin:auto }
header { position:sticky; top:0; z-index:1; background:#04061a; border-bottom:1px solid var(--line) }
nav,footer,.links { display:flex; align-items:center; gap:.25rem 1.1rem; flex-wrap:wrap }
nav { min-height:4rem }
a { display:inline-block; padding:.6rem 0; color:var(--accent); text-underline-offset:.25em }
nav a { color:#d6d4e7; font-size:.9rem; font-weight:600; text-decoration:none }
.brand { margin-right:auto; font-size:1rem; color:var(--ink) }
.brand::before { content:""; display:inline-block; width:.65rem; height:.65rem; background:#ff7a3d; border-radius:50%; margin-right:.5rem }
.play,.skip { color:#1d0f06; background:#ff7a3d; border-radius:.75rem; padding:.6rem 1rem; font-weight:700 }
.skip { position:fixed; z-index:2; top:-10rem; left:1rem }
.skip:focus { top:1rem }
a:hover,[aria-current] { text-decoration:underline; text-decoration-thickness:2px }
:focus-visible { outline:3px solid #ffd166; outline-offset:3px }
.hero,.intro { padding:clamp(2rem,6vw,5rem) 0 }
.hero,.story,.row { display:grid; grid-template-columns:1.35fr 1fr; align-items:start; gap:clamp(2rem,5vw,4rem) }
.intro { max-width:48rem; font-size:1.1rem }
h1,h2,h3 { color:var(--ink); line-height:1.12; letter-spacing:-.03em; margin:0 }
h1 { font-size:clamp(2.5rem,8vw,5.75rem); letter-spacing:-.05em; line-height:.99; margin:.25em 0; text-wrap:balance }
h2 { font-size:clamp(1.8rem,4vw,2.4rem) }
h3 { font-size:1.25rem }
h2 a,h3 a { color:inherit; padding:.15em 0; text-decoration-color:var(--accent); text-decoration-thickness:1px }
p { margin:.7rem 0 0 }
.lead,.question { font-size:clamp(1.18rem,2.2vw,1.45rem); line-height:1.4; color:var(--ink); text-wrap:balance }
.lead { margin-bottom:1.4rem }
.label,.tags { font:600 .78rem/1.5 ui-monospace,monospace }
.label { color:var(--accent); text-transform:uppercase; letter-spacing:.09em; margin:0 0 .7rem }
.tags { color:#b9b6d3 }
.period,.timeline time { font:600 .84rem/1.5 ui-monospace,monospace; color:var(--ink) }
.period { margin-top:.5rem; color:#c7c4df }
.timeline { margin:1.15rem 0 0; padding:0; list-style:none; font-size:.94rem }
.timeline li { position:relative; padding-left:1.3rem }
.timeline li:not(:last-child) { padding-bottom:1rem }
.timeline li:not(:last-child)::before { content:""; position:absolute; left:.25rem; top:.7rem; height:100%; border-left:1px solid var(--line) }
.timeline li::after { content:""; position:absolute; left:0; top:.48rem; width:.56rem; height:.56rem; background:var(--accent); border-radius:50% }
.timeline time { display:block; color:var(--accent) }
.milestones .timeline { margin:0; font-size:1.05rem }
.milestones li { display:flex; flex-wrap:wrap; align-items:baseline; gap:.2rem 1.25rem }
.milestones time { flex:0 0 6.5rem }
.milestones span { flex:1 1 16rem }
main>section,footer,.case .story { padding:2.25rem 0; border-top:1px solid var(--line) }
.grid { margin-top:1.5rem; display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr)); gap:1rem }
article,#now,#contact a { border:1px solid var(--line); background:#101027; padding:1.25rem; border-radius:1rem }
#now,#projects article { border-top:3px solid var(--accent) }
#now { --accent:#ff7a3d }
#now h2 { font-size:1.75rem }
#now h3 { margin-top:1.2rem; font-size:1.05rem }
#projects article { display:flex; flex-direction:column }
.links { margin-top:auto; padding-top:.7rem }
.story,.row { grid-template-columns:1fr 1.55fr }
.story h3:not(:first-child) { margin-top:1.8rem }
.story .lead { font-size:1.08rem; color:#b9b6d3; margin-bottom:0 }
.row p:first-child { margin-top:0 }
.row .links,.hero .links { padding-top:0 }
section>.row { margin-top:2.25rem }
.case { padding-bottom:2rem }
.case .intro { padding-top:1.5rem; padding-bottom:2rem }
.case .label { margin-top:1.4rem }
.case img { display:block; width:100%; height:auto; border-radius:1rem; margin-bottom:2rem }
.case .links a:first-child { color:#04061a; background:var(--accent); font-weight:650; text-decoration:none; padding:.6rem 1rem; border-radius:.75rem }
.case .links a:first-child:hover { text-decoration:underline }
#contact .grid { grid-template-columns:repeat(auto-fit,minmax(min(100%,23rem),1fr)) }
#contact strong { display:block; color:var(--ink) }
footer { justify-content:space-between }
@media(max-width:52rem) {
  .hero,.story,.row { grid-template-columns:1fr; gap:1.5rem }
  .row { gap:.5rem }
  .brand { display:none }
  nav { justify-content:space-between; gap:.4rem }
}
@media(max-width:40rem) {
  html { scroll-padding-top:7.5rem }
  nav { display:grid; grid-template-columns:repeat(3,1fr); gap:.15rem; text-align:center; padding:.3rem 0 }
  nav a { font-size:.84rem; padding:.72rem 0 }
  .play { padding:.2rem; line-height:1.3; align-content:center; min-height:2.75rem }
}
@media(max-height:20rem) { header { position:static } html { scroll-padding-top:1rem } }
`;
