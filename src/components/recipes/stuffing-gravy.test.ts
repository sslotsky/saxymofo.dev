import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { activeOption, isActive, optionKey } from './options.ts';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { parseQuantity, scaleQuantity } from './quantities.ts';

const { parse } = createRequire(import.meta.resolve('@builder.io/qwik-city/vite'))('yaml');
const slugs = ['sourdough-stuffing', 'vegetable-broth-gravy'] as const;

async function recipe(slug: string, lang: string) {
  const root = lang === 'en' ? '../../routes/recipes/' : `../../i18n/content/${lang}/recipes/`;
  const source = await readFile(new URL(`${root}${slug}/index.mdx`, import.meta.url), 'utf8');
  const [, header, body] = source.split('---');
  return { source, body, data: parse(header) };
}

for (const lang of ['en', 'ru', 'uk'] as const) {
  test(`${lang}: stuffing quantities scale and the egg is opt-in`, async () => {
    const { body, data } = await recipe(slugs[0], lang);
    const items: string[] = data.ingredients[0].items;
    assert.deepEqual(items.map(item => parseQuantity(item, lang)?.amounts), [
      [3, 4], [0.5], [0.5], [1], [1], [1], [1], [2], [1], [0.75], [0.25],
    ]);
    const cups = { en: 'cups', ru: 'стаканов', uk: 'склянок' }[lang];
    assert.ok(scaleQuantity(items[0], 2, lang).startsWith(`6–8 ${cups}`));
    const extra = body.match(/<Q>(1\/4 (?:cup|стакана|склянки))<\/Q>/)![1];
    assert.ok(scaleQuantity(extra, 2, lang).startsWith('1/2 '));
    assert.deepEqual(data.variations.map(optionKey), ['with-egg']);
    const egg = data.variations[0].add[0];
    assert.equal(egg.group, data.ingredients[0].group);
    assert.equal(egg.items.length, 1);
    assert.ok(scaleQuantity(egg.items[0], 2, lang).startsWith(`2 ${{ en: 'eggs', ru: 'яйца', uk: 'яйця' }[lang]}`));
    const instruction = body.match(/<Variation name="([^"]+)">([\s\S]*?)<\/Variation>/)!;
    for (const selected of [null, '', 'invalid', 'with-egg']) {
      assert.equal(isActive(activeOption(data.variations, selected), instruction[1]), selected === 'with-egg');
    }
    assert.match(instruction[2], /<Q>1 (?:egg|яйцо|яйце)<\/Q>/);
    for (const fixed of ['300°F', '375°F', '165°F', '20–30', '10–15']) {
      assert.ok(body.includes(fixed));
      assert.ok(!body.includes(`<Q>${fixed}`));
    }
  });

  test(`${lang}: stuffing and gravy preserve amounts and link without email framing`, async () => {
    for (const [i, slug] of slugs.entries()) {
      const { source, body, data } = await recipe(slug, lang);
      assert.deepEqual(data.tags, [i === 0 ? 'meals' : 'sauces']);
      assert.ok(parseQuantity(data.yield, lang));
      assert.ok(body.includes(`/recipes/${slugs[1 - i]}/`));
      assert.doesNotMatch(source, /Gmail|Hi Sam|mail\.google\.com|\b\d{1,2}:\d{2}\b/);
      for (const [, amount] of body.matchAll(/<Q>(.*?)<\/Q>/g)) {
        assert.ok(parseQuantity(amount, lang), amount);
      }
    }
    const stuffing = await recipe(slugs[0], lang);
    assert.ok(stuffing.body.includes('/recipes/fresh-cranberry-orange-sourdough/'));
    const gravy = await recipe(slugs[1], lang);
    assert.deepEqual(gravy.data.ingredients[0].items.map((item: string) => parseQuantity(item, lang)?.amounts), [
      [2], [0.25], [1], [1], [1], [2], [1.5], [1.5], [0.5], undefined, [1],
    ]);
    const broth = gravy.body.match(/<Q>(1 1\/2 (?:cups|стакана|склянки))<\/Q>/)![1];
    assert.ok(scaleQuantity(broth, 2, lang).startsWith('3 '));
    assert.doesNotMatch(gravy.body, /celery|сельдер|селер/);
  });
}
