import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
import { CONTENT } from '../src/content.ts';
import { checklistOf } from '../src/contract/checklist.ts';
import { chapterCards } from '../src/contract/words.ts';

const { module: { gamePortfolio, visitPortfolio } } = await runnerImport('./src/core/portfolio.ts', { configFile: false });

test('written and 3D portfolio visits keep drafts out of boards, picker and checklist', () => {
  for (const query of ['', 'for=college', 'for=college&view=page', 'for=recruiter']) {
    const visit = visitPortfolio(new URLSearchParams(query));
    const visible = JSON.stringify([visit.chapters, visit.college]);
    assert.doesNotMatch(visible, /still to come|to come:|still to be written|"placeholder":true/i);
    for (const world of ['ceres', 'saturn']) {
      if (!CONTENT.chapters[world].placeholder) continue;
      const cards = chapterCards(visit, world);
      assert.equal(cards[0].kicker, 'Guide');
      assert.ok(cards[0].body);
    }
    const published = checklistOf(CONTENT).filter(group => !group.placeholder);
    assert.deepEqual(checklistOf(visit), published);
    if (CONTENT.college.welcome.placeholder) assert.equal(visit.college.programme, '');
    for (const id of ['milestones', 'notes', 'tracks']) assert.ok(visit.college[id].items.length > 0);
  }
});

test('published stories and application entries survive filtering, and review keeps the source intact', () => {
  const source = structuredClone(CONTENT);
  source.chapters.ceres = source.chapters.earth;
  source.college.why = { placeholder: false, items: [source.chapters.mercury.cards[0]] };
  const before = structuredClone(source);
  const visit = gamePortfolio(source, false);
  assert.equal(visit.chapters.ceres, source.chapters.ceres);
  assert.equal(visit.college.why, source.college.why);
  assert.ok(checklistOf(visit).some(group => group.id === 'why'));
  assert.deepEqual(gamePortfolio(source, true), before);
  assert.deepEqual(source, before);
});
