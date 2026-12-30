import assert from 'node:assert/strict';
import { After, AfterAll, Before, BeforeAll, setDefaultTimeout } from '@cucumber/cucumber';
import { launchBrowser, visit } from '../browser.mjs';
import './portfolio.steps.mjs';
import './rover.steps.mjs';

setDefaultTimeout(100_000);
let browser;
let scenarios = 0;

BeforeAll(async () => { browser = await launchBrowser(); });
Before(async function ({ pickle }) {
  scenarios++;
  const tags = new Set(pickle.tags.map(tag => tag.name));
  this.session = await visit(browser, { mobile: tags.has('@mobile'), scripts: !tags.has('@nojs') });
  this.page = this.session.page;
});
After(async function () {
  await this.session?.close();
});
AfterAll(async () => {
  await browser?.close();
  assert.ok(scenarios > 0, 'No scenarios matched the selected tags');
});
