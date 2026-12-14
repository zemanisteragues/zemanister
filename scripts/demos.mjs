/**
 * At the Moon's project pads, test both ways of reaching each hands-on demo. Each
 * experiment must produce the answer expected from the controls. Preserve project links
 * and the Workshop trip. Run alone with node scripts/demos.mjs --url http://localhost:5191/
 * [--out /tmp/demos] [--mobile] [--reduced]. One headless browser, no external requests.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const { values } = parseArgs({options:{
  url: {type: 'string'}, out: {type: 'string'}, mobile: {type: 'boolean'}, reduced: {type: 'boolean'},
}});
if (!values.url || new URL(values.url).port === '5173') {
  console.error('Pass a test server URL with --url on a port other than 5173.');
  process.exit(2);
}
const url = new URL(values.url);
for (const [key, value] of Object.entries({ zone: 'projects', autostart: '1', mute: '1' })) url.searchParams.set(key, value);
if (values.reduced) url.searchParams.set('motion', 'reduced');
if (values.out) mkdirSync(values.out, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu', '--mute-audio'],
});
try {
  const page = await browser.newPage({
    viewport: values.mobile ? {width:390, height:844} : {width:1280, height:720},
    hasTouch: true, isMobile: !!values.mobile,
  });
  const failures = [];
  page.on('pageerror', (e) => failures.push(e.message));
  await page.goto(url.href);
  page.setDefaultTimeout(6000);
  await page.waitForFunction(() => {
    const z = window.__zemanister;
    return z?.ready && z.ctx.state.started && z.ctx.interactions.all.some((i) => i.id === 'projects-dwll');
  }, undefined, {timeout:60000});
  const tools = page.locator('#tools');
  const panel = tools.locator('.pd-scene');
  const choose = (name) => panel.getByRole('button', {name, exact:true}).click();
  const message = () => panel.locator('.pd-readout').innerText();
  const bayChecks = {
    async dwll() {
      assert.match(await message(), /Birch/);
      await choose('1000');
      assert.match(await message(), /Dune/);
      await choose('3');
      assert.match(await message(), /Cove/);
      await choose('500');
      assert.match(await message(), /No homes fit/);
      await choose('800');
    },
    async 'property-matching'() {
      assert.match(await message(), /Birch/);
      await panel.getByRole('group', {name:'Short walk'}).getByRole('button',{name:'4×'}).click();
      assert.match(await message(), /Dune .*64\.3/);
    },
    async 'realtime-chat'() {
      const input = panel.getByLabel('Test message');
      await input.pressSequentially('ping Moon');
      await choose('24');
      await choose('4');
      await choose('Send burst');
      await panel.locator('.pd-readout').filter({hasText:'Delivered 24.'}).waitFor();
      assert.match(await message(), /280 ms.*680 ms/);
      assert.equal(await panel.locator('.pd-receiver').textContent(), 'ping Moon');
      assert.equal(await panel.locator('.is-received').count(), 24);
      // A new burst with fewer messages than workers still takes one worker turn.
      await panel.getByRole('group', {name:'Messages'}).getByRole('button', {name:'1', exact:true}).click();
      await choose('20 ms');
      assert.equal(await panel.locator('.is-received').count(), 0);
      await input.fill('Return to base');
      await input.press('Enter');
      await panel.locator('.pd-readout').filter({hasText:'Delivered 1.'}).waitFor();
      assert.match(await message(), /120 ms.*120 ms/);
      assert.equal(await panel.locator('.pd-receiver').textContent(), 'Return to base');
      assert.equal(await panel.locator('.is-received').count(), 1);
    },
    async 'task-manager'() {
      const field = panel.getByLabel('New task');
      await field.pressSequentially('Map a new pass');
      await field.press('Enter');
      await choose('Field');
      assert.equal(await panel.getByText('Map a new pass', {exact:true}).count(), 0);
      await choose('Base');
      await choose('Complete Map a new pass');
      await choose('Upcoming');
      assert.equal(await panel.getByText('Map a new pass', {exact:true}).count(), 0);
      await choose('Done');
      await panel.getByLabel('Search tasks').fill(' NEW ');
      assert.equal(await panel.locator('.pd-task').count(), 1);
      await choose('Reopen Map a new pass');
      assert.equal(await panel.locator('.pd-task').count(), 0);
      await choose('Upcoming');
      await choose('Remove Map a new pass');
      assert.equal(await panel.locator('.pd-task').count(), 0);
      await panel.getByLabel('Search tasks').clear();
      await choose('All');
    },
    async 'vim-config'() {
      await page.keyboard.press('x');
      assert.match(await message(), /undo/);
      for (const key of 'ujlllllllllx') await page.keyboard.press(key);
      assert.match(await message(), /Solved/);
      await choose('Next puzzle');
      assert.match(await panel.locator('.pd-mode').innerText(), /2 \/ 3/);
      // Solve with the on-screen keys and exercise both marks on the last board.
      const tapKey = label => panel.locator('.pd-keys button').filter({hasText: label}).tap();
      await tapKey('Down');
      for (let i = 0; i < 9; i++) await tapKey('Right');
      await tapKey('Delete');
      await choose('Next puzzle');
      for (const key of 'llllllllx') await page.keyboard.press(key);
      assert.ok(await panel.getByRole('button', {name:'Play again'}).isDisabled());
      for (const key of 'jllx') await page.keyboard.press(key);
      assert.match(await message(), /Solved/);
      await choose('Play again');
      assert.match(await panel.locator('.pd-mode').innerText(), /1 \/ 3.*0 keys/);
    },
    async zemanister() {
      await choose('Pluto');
      await choose('12');
      // Count the rover marker's motion at launch. The dialog also has 10 ms button
      // transitions under reduced motion, and inspecting another time cancels a hop.
      const launch = await panel.evaluate((el) => {
        el.querySelector('.pd-primary').click();
        return {
          animations: el.querySelector('.pd-plot svg g').getAnimations().length,
          reduced: window.__zemanister.ctx.reducedMotion,
        };
      });
      if (values.reduced) assert.equal(launch.reduced, true);
      assert.equal(launch.animations, launch.reduced ? 0 : 1);
      assert.match(await message(), /Pluto .*3\.38 s.*40\.57 m/);
      await choose('50%');
      assert.match(await message(), /5\.00 m up/);
    },
  };
  for (const [id, check] of Object.entries(bayChecks)) {
    const key = 'projects-' + id;
    const links = await page.evaluate(async (id) => {
      const z = window.__zemanister;
      const item = z.ctx.interactions.all.find((i) => i.id === id);
      await z.teleport({ x:item.position.x, z:item.position.z, heading:0 });
      return item.card.links.map((link) => link.href);
    }, key);
    await page.waitForFunction((id) => window.__zemanister.ctx.interactions.focused?.id === id, key);
    if (id === 'zemanister') {
      assert.match(await page.locator('.card-go-label').innerText(), /Workshop on Ceres/);
      await page.locator('.card-secondary').tap();
    } else if (values.mobile) {
      await page.locator('.card-go').tap();
    } else await page.keyboard.press('Enter');
    await tools.locator('[data-demo="' + id + '"]').waitFor();
    assert.equal(await page.evaluate(() => window.__zemanister.ctx.state.paused), true);
    const destinations = await tools.locator('.pd-foot a').evaluateAll((list) => list.map((a) => a.getAttribute('href')));
    assert.deepEqual(destinations, links);
    await check();
    const fits = await tools.locator('.modal-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
    assert.ok(fits, id + ' overflows the dialog');
    if (values.out) {
      await tools.locator('.modal-body').evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({path:values.out + '/' + id + '.png'});
    }
    await tools.getByRole('button', {name:'Close tools'}).click();
    assert.equal(await panel.count(), 0);
    assert.equal(await page.evaluate(() => window.__zemanister.ctx.state.paused), false);
    console.log('ok', id);
  }
  await page.keyboard.press('t');
  await tools.locator('[data-tool="demos"]').click();
  for (const id of Object.keys(bayChecks)) {
    await tools.locator('[data-project="' + id + '"]').click();
    assert.equal(await panel.getAttribute('data-demo'), id);
  }
  await page.keyboard.press('Escape');
  await tools.locator('[data-tool="demos"]').waitFor();
  assert.equal(await panel.count(), 0);
  await page.keyboard.press('Escape');
  failures.push(...await page.evaluate(() => window.__zemanister.failures));
  assert.deepEqual(failures, []);
  console.log('[demos] Six project pads, interactive checks and menu access passed.');
} finally {
  await browser.close();
}
