import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Given, When, Then } from '@cucumber/cucumber';
import { startDriving } from '../browser.mjs';

Given('I have started driving', async function () {
  await startDriving(this.page);
  this.standardRate = await this.page.evaluate(() => window.__zemanister.ctx.rover.springRate);
  assert.ok(this.standardRate > 0);
});

When('I start a new visit on the same device', async function () {
  await this.session.checkErrors();
  await startDriving(this.page);
});

async function drive() {
  const { page } = this;
  const origin = await page.evaluate(() => {
    const { x, z } = window.__zemanister.ctx.rover.position;
    return { x, z };
  });
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(({ x, z }) => {
      const { state, input, rover } = window.__zemanister.ctx;
      return !state.paused && input.state.throttle > 0 &&
        Math.hypot(rover.position.x - x, rover.position.z - z) > 0.3;
    }, origin);
  } finally {
    await page.keyboard.up('w');
  }
}

When('I drive forward', drive);
Then('I can drive forward again', drive);

When('I pause the game', async function () {
  await this.page.keyboard.press('Escape');
  await this.page.locator('#pause.is-on').waitFor();
});

Then('pressing the accelerator leaves the rover and simulation still', async function () {
  const { page } = this;
  const snapshot = () => page.evaluate(() => {
    const { paused, steps } = window.__zemanister.state();
    const { x, y, z } = window.__zemanister.ctx.rover.position;
    return { paused, steps, x, y, z };
  });
  const before = await snapshot();
  assert.equal(before.paused, true);
  await page.keyboard.down('w');
  try {
    await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    });
    assert.deepEqual(await snapshot(), before);
  } finally {
    await page.keyboard.up('w');
  }
});

When('I resume from the pause menu', async function () {
  await this.page.getByRole('button', { name: 'Resume', exact: true }).press('Enter');
});

const panels = {
  'Rover garage': '[data-garage-done]',
  'Travel journal': '.album-missions',
  'Guitar & vinyl': '.studio-slot',
};

function tile(page, tool) {
  return page.locator('#tools .tool-tile').filter({ hasText: tool });
}

async function openTool(page, tool) {
  await page.keyboard.press('t');
  await tile(page, tool).press('Enter');
  await page.locator(panels[tool]).first().waitFor();
  assert.equal(await page.locator('#tools-title').innerText(), tool);
}

When('I open {string} from the tools menu', async function (tool) {
  await openTool(this.page, tool);
});

When('I go back one level', async function () {
  await this.page.keyboard.press('Escape');
});

Then('focus returns to {string} while the game stays paused', async function (tool) {
  assert.ok(await tile(this.page, tool).evaluate(el => el === document.activeElement));
  assert.ok(await this.page.evaluate(() => window.__zemanister.ctx.state.paused));
});

When('I dismiss the tools menu', async function () {
  await this.page.keyboard.press('Escape');
  await this.page.locator('#tools.is-on').waitFor({ state: 'hidden' });
});

Given('there is no space to save garage settings', async function () {
  await this.page.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'zemanister.garage.v1') throw new DOMException('Full', 'QuotaExceededError');
      return save.call(this, key, value);
    };
  });
});

When('I fit firm springs and the night cockpit', async function () {
  await openTool(this.page, 'Rover garage');
  await this.page.locator('[data-choice="firm"]').click();
  await this.page.locator('[data-choice="night"]').click();
});

Then('the garage explains that my changes last for this visit', async function () {
  assert.match(await this.page.locator('.garage-storage').innerText(), /Changes last for this visit/);
});

When('I close and reopen the garage', async function () {
  await this.page.locator('[data-garage-done]').click();
  await this.page.waitForFunction(() => !window.__zemanister.ctx.state.paused);
  await openTool(this.page, 'Rover garage');
});

async function checkGarage(page, expectedRate, cockpit, suspension) {
  const rate = await page.evaluate(() => window.__zemanister.ctx.rover.springRate);
  assert.ok(Math.abs(rate / expectedRate - 1) < 0.0001, 'Unexpected spring rate ' + rate);
  assert.equal(await page.locator('.seat-marks').getAttribute('data-cabin'), cockpit);
  if (!await page.locator('.garage').isVisible()) await openTool(page, 'Rover garage');
  for (const choice of [cockpit, suspension]) {
    assert.equal(await page.locator('[data-choice="' + choice + '"]').getAttribute('aria-pressed'), 'true');
  }
}

Then('the rover has firmer suspension and the night cockpit', async function () {
  await checkGarage(this.page, this.standardRate * 1.6, 'night', 'firm');
});

When('I restore factory parts', async function () {
  await this.page.getByRole('button', { name: 'Restore defaults' }).click();
});

Then('the standard suspension and cockpit are fitted', async function () {
  await checkGarage(this.page, this.standardRate, 'standard', 'balanced');
});

When('I tap through to the studio from the pause menu', async function () {
  await this.page.getByRole('button', { name: 'Help and pause' }).tap();
  await this.page.locator('#open-tools').tap();
  await tile(this.page, 'Guitar & vinyl').tap();
  await this.page.locator('.studio-slot').first().waitFor();
});

When('I record a reverse scratch on the last step followed by a forward scratch', async function () {
  const tap = name => this.page.getByRole('button', { name, exact: true }).tap();
  await tap('Write notes');
  await this.page.locator('.studio-slot').last().tap();
  await tap('Reverse');
  await tap('Forward');
});

Then('the scratch directions wrap around to the first step', async function () {
  const slots = this.page.locator('.studio-slot');
  assert.equal(await slots.count(), 16);
  assert.equal(await slots.first().getAttribute('aria-label'), 'Step 1, forward scratch');
  assert.equal(await slots.last().getAttribute('aria-label'), 'Step 16, reverse scratch');
});

Then('playback is stopped', async function () {
  assert.ok(await this.page.getByRole('button', { name: 'Play loop', exact: true }).isVisible());
  assert.equal(await this.page.evaluate(() => window.__zemanister.systems.studio.debug.playing), false);
});

Given('I have started driving at high quality and native resolution', async function () {
  await startDriving(this.page, '/?q=high&adaptive=0&mute=1');
  const settings = await this.page.evaluate(() => window.__zemanister.performance());
  assert.equal(settings.tier, 'high');
  assert.equal(settings.adaptive, false);
  assert.ok(settings.triangles > 0);
});

When('I save a photo without the caption strip', async function () {
  await this.page.keyboard.press('c');
  const dialog = this.page.getByRole('dialog', { name: 'Photo mode' });
  const frame = dialog.getByRole('switch', { name: /Frame/ });
  await frame.click();
  assert.equal(await frame.getAttribute('aria-checked'), 'false');
  const [download] = await Promise.all([
    this.page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  this.photo = download;
});

Then('the downloaded PNG contains a full-resolution view of the Moon', async function () {
  assert.match(this.photo.suggestedFilename(), /^zemanister-moon-\d{8}-\d{6}\.png$/);
  const file = await readFile(await this.photo.path());
  assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  // Decode the actual export. Downsampling avoids GPU-specific pixel comparisons
  // while still detecting an empty or cleared WebGL drawing buffer.
  const shot = await this.page.evaluate(async data => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const sample = document.createElement('canvas');
    sample.width = 32;
    sample.height = 20;
    const ctx = sample.getContext('2d');
    ctx.drawImage(img, 0, 0, 32, 20);
    const pixels = ctx.getImageData(0, 0, 32, 20).data;
    return { width: img.naturalWidth, height: img.naturalHeight, colors: new Set(new Uint32Array(pixels.buffer)).size };
  }, file.toString('base64'));
  assert.deepEqual({ width: shot.width, height: shot.height }, this.page.viewportSize());
  assert.ok(shot.colors > 32, 'The exported frame looks blank');
});

When('I close photo mode', async function () {
  await this.page.getByRole('button', { name: 'Close photo mode' }).click();
});
