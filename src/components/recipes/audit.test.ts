import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { activeOption, isActive, optionKey } from './options.ts';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { scaleQuantity } from './quantities.ts';

const { parse } = createRequire(import.meta.resolve('@builder.io/qwik-city/vite'))('yaml');

async function recipe(slug: string, lang: string) {
  const root = lang === 'en' ? '../../routes/recipes/' : `../../i18n/content/${lang}/recipes/`;
  const source = await readFile(new URL(`${root}${slug}/index.mdx`, import.meta.url), 'utf8');
  const [, header, body] = source.split('---');
  return { source, body, data: parse(header) };
}

for (const lang of ['en', 'ru', 'uk'] as const) {
  test(`${lang}: cranberry bake variations keep ingredients and fixed pan dimensions`, async () => {
    const { body, data } = await recipe('fresh-cranberry-orange-sourdough', lang);
    assert.deepEqual(data.variations.map(optionKey), ['dutch-oven']);
    assert.equal(data.variations[0].ingredients, undefined);
    assert.deepEqual(data.ingredients.flatMap((group: { items: string[] }) => group.items.map(item => Number(item.match(/^\d+/)![0]))), [300, 75, 260, 75, 15, 15, 8, 75, 1]);
    const yield2 = scaleQuantity(data.yield, 2, lang);
    assert.match(yield2, lang === 'en' ? /8\.5 × 4\.5/ : /21,5 × 11,5/);
    assert.doesNotMatch(yield2, /17 ×/);
    for (const selected of [null, '', 'unknown', 'dutch-oven']) {
      const active = activeOption(data.variations, selected);
      const visible = body.replace(/<Variation name="([^"]+)">([\s\S]*?)<\/Variation>/g, (_: string, name: string, content: string) => isActive(active, name) ? content : '');
      const dutch = selected === 'dutch-oven';
      assert.equal(visible.includes('475°F'), dutch);
      assert.equal(visible.includes('425°F'), !dutch);
      assert.equal(visible.includes('375'), !dutch);
      assert.match(visible, /820 [gг]/);
      assert.doesNotMatch(visible, /<Q>820/);
      assert.match(visible, /2 (?:hours|часов|години)/);
      assert.match(visible, /12[– ](?:to )?16/);
      if (dutch) {
        assert.match(visible, /45/);
        assert.match(visible, /205–210°F/);
      }
    }
  });

  test(`${lang}: loaf weights and renamed pasta variation retain their contracts`, async () => {
    const challah = await recipe('sourdough-challah', lang);
    assert.match(challah.data.yield, /863/);
    assert.match(challah.body, /216 [gг]/);
    assert.match(challah.body, /288 [gг]/);
    assert.doesNotMatch(challah.body, /<Q>(?:216|288|863)/);
    const dutch = await recipe('dutch-oven-sourdough', lang);
    assert.match(dutch.body, /850 [gг]/);
    assert.doesNotMatch(dutch.body, /<Q>850|2\.5|2,5/);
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
