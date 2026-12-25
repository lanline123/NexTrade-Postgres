// Run with Node 22.6+ and --experimental-strip-types --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSearchPageConfig, normalizeSearchPageConfig } from './model.ts';

test('no saved data falls back to defaults as a fresh copy', () => {
  for (const raw of [undefined, null, 'junk', 42, []]) {
    assert.deepEqual(normalizeSearchPageConfig(raw), defaultSearchPageConfig);
  }
  const copy = normalizeSearchPageConfig(undefined);
  copy.guessWords[0].text = '改掉';
  copy.rankTabs[0].title = '改掉';
  assert.notEqual(defaultSearchPageConfig.guessWords[0].text, '改掉');
  assert.notEqual(defaultSearchPageConfig.rankTabs[0].title, '改掉');
  assert.equal(defaultSearchPageConfig.guessWords.length, 8);
  assert.deepEqual(defaultSearchPageConfig.rankTabs.map(tab => tab.source), ['sale', 'new', 'best']);
});

test('unknown fields are dropped and wrong types fall back per field', () => {
  const config = normalizeSearchPageConfig({
    placeholder: '  搜点什么  ',
    aiDefaultOn: 1,
    showHistory: 0,
    showGuess: 'yes',
    accentColor: '',
    backgroundColor: '  ',
    rankCount: '99',
    legacyJunk: { nested: true },
  });
  assert.equal(config.placeholder, '搜点什么');
  assert.equal(config.aiDefaultOn, true);
  assert.equal(config.showHistory, false);
  assert.equal(config.showGuess, true);
  assert.equal(config.accentColor, ''); // empty = follow theme --general, kept on purpose
  assert.equal(config.backgroundColor, '#ffffff');
  assert.equal(config.rankCount, 30);
  assert.equal('legacyJunk' in config, false);
  assert.equal(normalizeSearchPageConfig({ rankCount: 1 }).rankCount, 3);
  assert.equal(normalizeSearchPageConfig({ rankCount: 'abc' }).rankCount, 10);
});

test('guess words, banners and rank tabs are guarded and clamped', () => {
  const config = normalizeSearchPageConfig({
    guessWords: [
      '纯字符串词',
      { text: ' 带角标 ', badge: '热', extra: 1 },
      { text: '  ' },
      { badge: '无词' },
      ...Array.from({ length: 30 }, (_, i) => ({ text: `词${i}` })),
    ],
    banners: [
      { picUrl: 'a.png', picLink: '/pages/x', picTitle: '标题', extra: 1 },
      { picLink: '/no-image' },
      ...Array.from({ length: 12 }, (_, i) => ({ picUrl: `${i}.png` })),
    ],
    rankTabs: [
      { title: '手选榜', source: 'manual', products: [
        { productId: '7', productName: '商品七', picUrl: 'p.png', extra: 1 },
        { productId: 7, productName: '重复' },
        { productId: 0, productName: '无效 id' },
        { productId: 8 },
        { productId: 9.5, productName: '非整数 id' },
      ] },
      { source: 'bogus' },
      ...Array.from({ length: 8 }, (_, i) => ({ title: `榜${i}`, source: 'hot' })),
    ],
  });
  assert.equal(config.guessWords.length, 24);
  assert.deepEqual(config.guessWords[0], { text: '纯字符串词' });
  assert.deepEqual(config.guessWords[1], { text: '带角标', badge: '热' });
  assert.equal(config.banners.length, 10);
  assert.deepEqual(config.banners[0], { picUrl: 'a.png', picLink: '/pages/x', picTitle: '标题' });
  assert.equal(config.rankTabs.length, 6);
  assert.deepEqual(config.rankTabs[0].products, [{ productId: 7, productName: '商品七', picUrl: 'p.png' }]);
  assert.deepEqual(config.rankTabs[1], { title: '热销榜', source: 'sale' });
});

test('guess source switches default on and are guarded; historyCount kept for compat', () => {
  const defaults = normalizeSearchPageConfig(undefined);
  assert.equal(defaults.guessUsePersonal, true);
  assert.equal(defaults.guessUseHot, true);
  assert.equal(defaults.guessUseNew, true);
  const config = normalizeSearchPageConfig({
    guessUsePersonal: 0,
    guessUseHot: false,
    guessUseNew: 'yes',
    historyCount: 99,
    guessWords: [
      { text: '手配词' },
      { text: '个人词', source: 'personal' },
      { text: '坏来源', source: 'bogus' },
    ],
  });
  assert.equal(config.guessUsePersonal, false);
  assert.equal(config.guessUseHot, false);
  assert.equal(config.guessUseNew, true); // wrong type falls back to default on
  assert.equal(config.historyCount, 10); // deprecated field still clamped, just unused
  assert.deepEqual(config.guessWords, [
    { text: '手配词' },
    { text: '个人词', source: 'personal' },
    { text: '坏来源' },
  ]);
});

test('explicit empty arrays are respected, missing arrays use defaults', () => {
  const cleared = normalizeSearchPageConfig({ guessWords: [], banners: [], rankTabs: [] });
  assert.deepEqual(cleared.guessWords, []);
  assert.deepEqual(cleared.banners, []);
  assert.deepEqual(cleared.rankTabs, []);
  const missing = normalizeSearchPageConfig({ guessWords: 'nope', rankTabs: null });
  assert.equal(missing.guessWords.length, 8);
  assert.equal(missing.rankTabs.length, 3);
});
