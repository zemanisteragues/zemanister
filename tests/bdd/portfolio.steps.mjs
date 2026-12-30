import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Given, When, Then } from '@cucumber/cucumber';

function projectLink(page, project) {
  return page.locator('h2').getByRole('link', { name: project, exact: true });
}

function milestones(container) {
  return container.locator('.timeline li').evaluateAll(items => items.map(item => ({
    date: item.querySelector('time').dateTime, text: item.innerText,
  })));
}

Given('I am reading the project directory', async function () {
  await this.page.goto('/projects/');
});

When('I follow the {string} case study', async function (project) {
  const link = projectLink(this.page, project);
  this.milestones = await milestones(this.page.locator('section').filter({ has: link }));
  this.project = project;
  await link.click();
});

Then('I see the same milestones as in the directory', async function () {
  assert.match(new URL(this.page.url()).pathname, /^\/projects\/[^/]+\/$/);
  assert.equal(await this.page.locator('h1').innerText(), this.project);
  assert.ok(this.milestones.length > 0);
  assert.deepEqual(await milestones(this.page), this.milestones);
});

Then('the page fits my phone', async function () {
  const size = await this.page.evaluate(() => ({
    width: document.documentElement.scrollWidth, viewport: window.innerWidth,
  }));
  assert.equal(size.viewport, 390);
  assert.ok(size.width <= size.viewport + 1, 'Page overflows at ' + size.width + 'px');
});

When('I follow the link back to all projects', async function () {
  await this.page.getByRole('link', { name: /All projects/ }).click();
});

Then('I can find {string} in the directory again', async function (project) {
  assert.equal(new URL(this.page.url()).pathname, '/projects/');
  await projectLink(this.page, project).waitFor();
});

Given('I am reading the written portfolio', async function () {
  await this.page.goto('/portfolio/');
});

When('I use the first tab stop to skip navigation', async function () {
  await this.page.keyboard.press('Tab');
  assert.equal(await this.page.locator(':focus').innerText(), 'Skip to content');
  await this.page.keyboard.press('Enter');
});

Then('keyboard focus lands on the main content', async function () {
  await this.page.locator('main:focus').waitFor();
});

When('I activate Contact with the keyboard', async function () {
  await this.page.getByRole('navigation').getByRole('link', { name: 'Contact', exact: true }).press('Enter');
});

Then('I can email Vimanyu from the contact section', async function () {
  const mail = this.page.locator('#contact:target a[href^="mailto:"]');
  await mail.waitFor();
  assert.equal(await mail.getAttribute('href'), 'mailto:vimanyusharma.mail@gmail.com');
});

Given('I am reading the experience page', async function () {
  await this.page.goto('/experience/');
});

When('I follow the résumé link and download the PDF', async function () {
  await this.page.getByRole('link', { name: 'Résumé', exact: true }).click();
  assert.equal(new URL(this.page.url()).pathname, '/resume/');
  const [download] = await Promise.all([
    this.page.waitForEvent('download'),
    this.page.getByRole('link', { name: 'Download PDF' }).click(),
  ]);
  this.download = download;
});

Then('I receive a complete résumé PDF', async function () {
  assert.equal(this.download.suggestedFilename(), 'Vimanyu-Sharma-Resume.pdf');
  const file = await readFile(await this.download.path());
  assert.equal(file.toString('ascii', 0, 5), '%PDF-');
  assert.match(file.subarray(-32).toString('ascii'), /%%EOF\s*$/);
  assert.ok(file.equals(await readFile('dist/Vimanyu-Sharma-Resume.pdf')), 'Downloaded PDF differs from the build');
});

Given('I use a college invitation containing a draft preview flag', async function () {
  await this.page.goto('/?for=college&checklist=drafts&q=low&mute=1', { waitUntil: 'commit' });
  await this.page.locator('#college-start').waitFor({ timeout: 90_000 });
  assert.doesNotMatch(await this.page.locator('#college-welcome').innerText(), /placeholder|still to be written/i);
});

When('I start driving from the college welcome', async function () {
  await this.page.locator('#college-start').press('Enter');
  await this.page.waitForFunction(() => window.__zemanister.ctx.state.started);
});

Then('I arrive on Ceres with only published material', async function () {
  const visit = await this.page.evaluate(() => {
    const game = window.__zemanister;
    return {
      world: game.state().world, college: game.state().college, drafts: game.checklist.state().drafts,
      welcome: game.ctx.content.college.welcome.placeholder,
    };
  });
  assert.deepEqual(visit, { world: 'ceres', college: true, drafts: false, welcome: false });
});

Then('I am back on the Moon outside the college visit', async function () {
  const visit = await this.page.evaluate(() => {
    const { world, college } = window.__zemanister.state();
    return { world, college };
  });
  assert.deepEqual(visit, { world: 'moon', college: false });
});
