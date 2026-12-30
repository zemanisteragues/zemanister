// The same routes are available in the dev server and on a plain static host.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, mergeConfig, type Connect } from 'vite';
import base from '../vite.config.ts';
import { physicsBuild } from './physics-build.ts';
import { CONTENT } from '../src/content.ts';
import { ownerHtml, siteHead, sitemap } from './site.mjs';
import { staticPages } from './portfolio.mjs';
import { resumeHtml } from './resume.mjs';

const pages = staticPages(CONTENT);
pages.set('resume/index.html', resumeHtml(CONTENT));
pages.set('sitemap.xml', sitemap(pages));
let verification = '';
let analytics = false;
let observer: string;

// A directory URL needs its trailing slash for relative links to resolve correctly.
const directoryRedirect: Connect.NextHandleFunction = (req, res, next) => {
  const url = req.url ?? '/';
  const path = url.split('?')[0].slice(1);
  if (!pages.has(path + '/index.html')) return next();
  const search = url.slice(path.length + 1);
  res.writeHead(308, { Location: './' + path.split('/').at(-1) + '/' + search }).end();
};

export default mergeConfig(base, defineConfig({
  appType: 'mpa',
  plugins: [physicsBuild(), {
    name: 'portfolio-html',
    configResolved(config) {
      verification = config.env.VITE_GOOGLE_SITE_VERIFICATION || '';
      const rate = Number(config.env.VITE_VITALS_SAMPLE_RATE);
      analytics = config.command === 'build' && rate > 0 && rate <= 1;
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replace('<!--site-head-->', () => siteHead(CONTENT, verification))
          .replace('<!--owner-->', () => ownerHtml(CONTENT));
      },
    },
    buildStart() {
      if (analytics) observer = this.emitFile({ type: 'chunk', id: 'src/observer.ts', name: 'observer' });
    },
    generateBundle() {
      for (const [fileName, page] of pages) {
        let source = page;
        if (analytics && fileName.endsWith('.html')) {
          const path = '../'.repeat(fileName.split('/').length - 1) + this.getFileName(observer);
          source = page.replace('</head>', `<script type="module" src="${path}"></script></head>`);
        }
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use(directoryRedirect);
      const missing = readFileSync(resolve(server.config.root, server.config.build.outDir, '404.html'));
      // Vite has resolved directory indexes here, but its HTML handler runs next.
      return () => server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0].slice(1);
        if (path === 'index.html' || pages.has(path)) return next();
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(missing);
      });
    },
    configureServer(server) {
      server.middlewares.use(directoryRedirect);
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0].slice(1);
        if (!path) return next();
        const source = pages.get(path.endsWith('/') ? path + 'index.html' : path);
        if (!source) return next();
        res.setHeader('Content-Type', path.endsWith('.xml') ? 'application/xml' : 'text/html; charset=utf-8');
        res.end(source);
      });
    },
  }],
}));
