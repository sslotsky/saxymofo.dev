import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { activeOption, isActive, optionKey } from './options.ts';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { parseQuantity, scaleQuantity } from './quantities.ts';

const { parse } = createRequire(import.meta.resolve('@builder.io/qwik-city/vite'))('yaml');

async function recipe(slug: string, lang: string) {
  const root = lang === 'en' ? '../../routes/recipes/' : `../../i18n/content/${lang}/recipes/`;
  const source = await readFile(new URL(`${root}${slug}/index.mdx`, import.meta.url), 'utf8');
  const [, header, body] = source.split('---');
  return { source, body, data: parse(header) };
}

for (const lang of ['en', 'ru', 'uk'] as const) {
  test(`${lang}: every syrup flavor uses low-water ratios and proportional scaling`, async () => {
    const { body, data } = await recipe('fruit-syrup', lang);
    assert.deepEqual(data.variations.map(optionKey), ['blueberry-maple', 'peach-vanilla']);
    for (const groups of [data.ingredients, ...data.variations.map((v: { ingredients: unknown }) => v.ingredients)]) {
      const items: string[] = groups[0].items;
      assert.deepEqual(items.slice(0, 4).map(item => parseQuantity(item, lang)?.amounts), [[2], [0.5, 0.75], [2, 3], [1]]);
      for (const scale of [1, 1.5, 2]) {
        for (const [i, amounts] of [[2], [0.5, 0.75], [2, 3], [1]].entries()) {
          assert.deepEqual(parseQuantity(scaleQuantity(items[i], scale, lang), lang)?.amounts, amounts.map(n => n * scale));
        }
      }
    }
    for (const selected of [null, '', 'unknown', 'blueberry-maple', 'peach-vanilla']) {
      const active = activeOption(data.variations, selected);
      const visible = body.replace(/<Variation name="([^"]+)">([\s\S]*?)<\/Variation>/g, (_: string, name: string, content: string) => isActive(active, name) ? content : '');
      const amounts = [...visible.matchAll(/<Q>(.*?)<\/Q>/g)].map(match => parseQuantity(match[1], lang)?.amounts);
      for (const expected of [[2], [0.5, 0.75], [2, 3], [1]]) {
        assert.ok(amounts.some(amount => JSON.stringify(amount) === JSON.stringify(expected)));
      }
      assert.equal((visible.match(/8–10/g) ?? []).length, 1);
      assert.match(visible, /10–15/);
      assert.doesNotMatch(visible, /<Q>(?:8–10|10–15)/);
    }
    assert.doesNotMatch(body, /3 to 4 weeks|3–4 (?:недель|тижнів)/);
  });

  test(`${lang}: hummus keeps its water budget but uses fixed per-tumbler increments`, async () => {
    const { body, data } = await recipe('ultra-smooth-hummus', lang);
    const water: string = data.ingredients.flatMap((group: { items: string[] }) => group.items).find((item: string) => /^2-3 /.test(item));
    assert.deepEqual(parseQuantity(water, lang)?.amounts, [2, 3]);
    assert.deepEqual(parseQuantity(scaleQuantity(water, 2, lang), lang)?.amounts, [4, 6]);
    assert.match(body, lang === 'en' ? /in 1 tbsp increments per tumbler load/ : /по 1 ст\. л\./);
    assert.doesNotMatch(body, /<Q>1 (?:tbsp|ст\. л\.)<\/Q>/);
    assert.match(body, lang === 'en' ? /Stop adding water as soon as it is creamy/ : lang === 'ru' ? /Как только хумус станет кремовым/ : /Щойно хумус стане кремовим/);
    assert.match(body, /<Q>2(?: to |–)3 (?:tbsp|ст\. л\.)<\/Q>/);
  });
}
