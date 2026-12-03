import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { axisErrors, axisParams, axisSearch, axisState, matchesWhen, resolveGroups } from './axes.ts';
import type { Axis, AxisState } from './axes';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { scaleQuantity } from './quantities.ts';
// @ts-ignore Node's native TypeScript runner needs the source extension.
import { onRequest } from '../../routes/recipes/dutch-oven-sourdough/index.ts';

const { parse } = createRequire(import.meta.resolve('@builder.io/qwik-city/vite'))('yaml');
const root = new URL('../../routes/recipes/', import.meta.url);

async function recipe(slug: string, lang: string) {
  const dir = lang === 'en' ? root : new URL(`../../i18n/content/${lang}/recipes/`, import.meta.url);
  const source = await readFile(new URL(`${slug}/index.mdx`, dir), 'utf8');
  const [, header, body] = source.split('---');
  return { body, data: parse(header) };
}

function visibleBody(body: string, state: AxisState) {
  const stack = [true];
  return body.split(/(<When [^>]+>|<\/When>)/).map(part => {
    if (part.startsWith('<When ')) {
      const conditions = Object.fromEntries([...part.matchAll(/([\w-]+)="([^"]+)"/g)].map(m => [m[1], m[2]]));
      assert.ok(Object.keys(conditions).every(key => key in state), 'When references a declared axis');
      stack.push(stack.at(-1)! && matchesWhen(conditions, state));
    } else if (part === '</When>') {
      assert.ok(stack.length > 1, 'balanced When blocks');
      stack.pop();
    } else return stack.at(-1) ? part : '';
    return '';
  }).join('');
}

function combinations(axes: Axis[]): AxisState[] {
  return axes.reduce<AxisState[]>((states, axis) => states.flatMap(state => axis.options.map(option => ({ ...state, [axis.id]: option.slug }))), [{}]);
}

const panOnly = /8\.5|21,5|binder clips|pan rim|loaf pan|oiled pan|зажим|затискач|кра[яю] форм|хлебн[а-я]+ форм|хлібн[а-яії]+ форм|змащену форму|смазанную форму/i;
const dutchOnly = /Lodge|Dutch oven|basket|boule|(?:^|\s)казан|корзин|кошик|475°F|208°F/i;

for (const lang of ['en', 'ru', 'uk']) {
  for (const slug of ['toaster-sourdough', 'fresh-cranberry-orange-sourdough']) {
    test(`${lang}/${slug}: every bake × hydration × flour × schedule combination at 1× and 2×`, async () => {
      const { data, body } = await recipe(slug, lang);
      const axes: Axis[] = data.axes;
      assert.deepEqual(axisErrors(axes), []);
      const states = combinations(axes);
      assert.equal(states.length, slug === 'toaster-sourdough' ? 54 : 6);
      for (const state of states) {
        const params = axisParams(axes, state);
        const expectedWater = (slug === 'toaster-sourdough' ? { '67': 250, '75': 280, '80': 300 } : { '67': 236, '75': 260, '80': 285 })[state.hydration];
        assert.equal(params.water, expectedWater);
        const visible = visibleBody(body, state);
        const dutch = state.bake === 'dutch-oven';
        if (dutch) {
          assert.doesNotMatch(visible, panOnly);
          assert.match(visible, /Lodge/);
          assert.match(visible, /475°F/);
          assert.match(visible, /45/);
          assert.match(visible, /20–25/);
          assert.match(visible, slug === 'toaster-sourdough' ? /208°F/ : /205–210°F/);
        } else {
          assert.doesNotMatch(visible, dutchOnly);
          assert.match(visible, /8\.5|21,5/);
          assert.match(visible, slug === 'toaster-sourdough' ? /420°F/ : /425°F/);
        }
        if (slug === 'toaster-sourdough' && dutch) {
          assert.equal(/12–16/.test(visible), state.schedule === 'overnight-pan');
          assert.equal(/4–6/.test(visible), true);
        }
        for (const scale of [1, 2]) {
          const unit = lang === 'en' ? 'g' : 'г';
          const items = resolveGroups(data.ingredients, params).flatMap(group => group.items).map(item => scaleQuantity(item, scale, lang));
          assert.ok(items.some(item => item.startsWith(`${expectedWater! * scale} ${unit} `)));
          const rendered = visible.replace(/<Q param="(\w+)" unit="([^"]+)"\s*\/>/g, (_, param, unit) => {
            assert.ok(param in params);
            return scaleQuantity(`${params[param]} ${unit}`, scale, lang);
          }).replace(/<Q>(.*?)<\/Q>/g, (_, text) => scaleQuantity(text, scale, lang));
          assert.ok(rendered.includes(`${expectedWater! * scale} ${unit}`));
          assert.doesNotMatch(rendered, /<Q|\{water\}/);
          assert.equal(rendered.includes('475°F'), dutch);
          assert.doesNotMatch(visible, /<Q>(?:\d+[^<]*(?:minutes|hours|минут|час|хвилин|годин)|(?:420|450|475|208)°|(?:8\.5|21,5|820)\b)/);
          assert.match(scaleQuantity(data.yield, scale, lang), new RegExp(`^${scale} `));
        }
        const search = axisSearch('?lang=ru&scale=2', axes, state);
        assert.deepEqual(axisState(axes, new URLSearchParams(search)), state);
      }
    });
  }

  test(`${lang}: missing/invalid axes fall back and explicit bake overrides legacy cranberry links`, async () => {
    const { data } = await recipe('fresh-cranberry-orange-sourdough', lang);
    for (const search of ['', 'bake=&hydration=', 'bake=unknown&hydration=99', 'v=base']) {
      assert.deepEqual(axisState(data.axes, new URLSearchParams(search)), { bake: 'loaf-pans', hydration: '75' });
    }
    assert.deepEqual(axisState(data.axes, new URLSearchParams('v=dutch-oven&hydration=80')), { bake: 'dutch-oven', hydration: '80' });
    assert.equal(axisState(data.axes, new URLSearchParams('bake=loaf-pans&v=dutch-oven')).bake, 'loaf-pans');
    const toaster = await recipe('toaster-sourdough', lang);
    assert.deepEqual(axisState(toaster.data.axes, new URLSearchParams('bake=dutch-oven&v=25-white-whole-wheat&s=overnight-pan-proof')), { bake: 'dutch-oven', hydration: '75', flour: '25-www', schedule: 'overnight-pan' });
  });
}

test('retired Dutch oven page permanently redirects while preserving language, scale and hydration', async () => {
  for (const lang of ['en', 'ru', 'uk']) {
    const dir = lang === 'en' ? root : new URL(`../../i18n/content/${lang}/recipes/`, import.meta.url);
    await assert.rejects(readFile(new URL('dutch-oven-sourdough/index.mdx', dir)), { code: 'ENOENT' });
    const url = new URL(`https://example.com/recipes/dutch-oven-sourdough/?lang=${lang}&scale=2&hydration=80`);
    const event = { url, redirect: (status: number, location: string) => ({ status, location }) };
    assert.throws(() => onRequest(event as unknown as Parameters<typeof onRequest>[0]), error => {
      const { status, location } = error as { status: number; location: string };
      assert.equal(status, 301);
      const target = new URL(location, url);
      assert.equal(target.pathname, '/recipes/toaster-sourdough/');
      assert.equal(target.searchParams.get('lang'), lang);
      assert.equal(target.searchParams.get('scale'), '2');
      assert.equal(target.searchParams.get('hydration'), '80');
      assert.equal(target.searchParams.get('bake'), 'dutch-oven');
      assert.equal(target.searchParams.get('flour'), '25-www');
      return true;
    });
  }
});

test('recipe cross-links target current recipes rather than the retired page', async () => {
  const slugs = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isDirectory() && (await readdir(new URL(`${entry.name}/`, root))).includes('index.mdx')) slugs.push(entry.name);
  }
  for (const lang of ['en', 'ru', 'uk']) {
    for (const slug of slugs) {
      const { body } = await recipe(slug, lang);
      for (const [, destination] of body.matchAll(/\]\(\/recipes\/([^/?#)]+)\//g)) assert.ok(slugs.includes(destination), `${lang}/${slug} links to ${destination}`);
    }
  }
});
