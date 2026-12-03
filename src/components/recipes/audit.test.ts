import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { activeOption } from './options.ts';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { scaleQuantity } from './quantities.ts';

// @ts-ignore Node's native TypeScript runner needs the source extension.
import { axisParams, axisState, resolveGroups } from './axes.ts';

const { parse } = createRequire(import.meta.resolve('@builder.io/qwik-city/vite'))('yaml');

async function recipe(slug: string, lang: string) {
  const root = lang === 'en' ? '../../routes/recipes/' : `../../i18n/content/${lang}/recipes/`;
  const source = await readFile(new URL(`${root}${slug}/index.mdx`, import.meta.url), 'utf8');
  const [, header, body] = source.split('---');
  return { source, body, data: parse(header) };
}

for (const lang of ['en', 'ru', 'uk'] as const) {
  test(`${lang}: cranberry axes preserve the original default formula`, async () => {
    const { body, data } = await recipe('fresh-cranberry-orange-sourdough', lang);
    const state = axisState(data.axes, new URLSearchParams());
    assert.deepEqual(state, { bake: 'loaf-pans', hydration: '75' });
    const groups = resolveGroups(data.ingredients, axisParams(data.axes, state));
    assert.deepEqual(groups.flatMap(group => group.items.map(item => Number(item.match(/^\d+/)![0]))), [300, 75, 260, 75, 15, 15, 8, 75, 1]);
    assert.match(body, /820 [gг]/);
    assert.doesNotMatch(body, /<Q>820|<Variation/);
    assert.equal(data.variations, undefined);
    assert.doesNotMatch(scaleQuantity(data.yield, 2, lang), /17 ×/);
    assert.equal(axisState(data.axes, new URLSearchParams('v=dutch-oven')).bake, 'dutch-oven');
  });

  test(`${lang}: loaf weights and renamed pasta variation retain their contracts`, async () => {
    const challah = await recipe('sourdough-challah', lang);
    assert.match(challah.data.yield, /863/);
    assert.match(challah.body, /216 [gг]/);
    assert.match(challah.body, /288 [gг]/);
    assert.doesNotMatch(challah.body, /<Q>(?:216|288|863)/);
    const cream = await recipe('cashew-cream', lang);
    assert.equal(activeOption(cream.data.variations, 'garlic-herb-pasta-sauce'), 'garlic-herb-pasta-sauce');
    assert.match(cream.body, /<Variation name="garlic-herb-pasta-sauce">/);
    assert.doesNotMatch(cream.source, /name: Garlic Herb Pasta Sauce|для паст[ыи] [сз] травами/);
  });
}

test('translated hummus can counts inflect while package weights stay fixed', async () => {
  for (const lang of ['ru', 'uk'] as const) {
    const { body } = await recipe('ultra-smooth-hummus', lang);
    const amount = body.match(/<Q>(1 \(425 г\) банка)<\/Q>/)![1];
    assert.equal(scaleQuantity(amount, 2, lang), '2 (425 г) банки');
  }
});
