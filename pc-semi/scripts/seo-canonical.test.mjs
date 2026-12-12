import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalBrandPath,
  canonicalCategoryPath,
  canonicalProductPath,
  isCanonicalPath,
  normalizeSeoIdentification,
  seoLastModified,
  sitemapShardCount,
  sitemapShardSlice,
} from '../src/lib/seo-canonical.ts';

test('商品规范形态：有标识带标识，无标识用 sn', () => {
  assert.equal(canonicalProductPath('SN001', 'phones'), '/product/phones.SN001');
  assert.equal(canonicalProductPath('SN001', ''), '/product/SN001');
  assert.equal(canonicalProductPath('SN001', null), '/product/SN001');
  assert.equal(canonicalProductPath('', 'phones'), '');
});

test('标识归一：大写转小写，非法形态弃用', () => {
  assert.equal(normalizeSeoIdentification('Phones-2026'), 'phones-2026');
  assert.equal(normalizeSeoIdentification('手机'), '');
  assert.equal(normalizeSeoIdentification('-phones-'), '');
  assert.equal(canonicalProductPath('SN001', 'bad slug!'), '/product/SN001');
});

test('分类/品牌规范形态', () => {
  assert.equal(canonicalCategoryPath(12, 'phones'), '/category/phones');
  assert.equal(canonicalCategoryPath(12, ''), '/category/12');
  assert.equal(canonicalCategoryPath(0, ''), '');
  assert.equal(canonicalBrandPath(7), '/brand/7');
  assert.equal(canonicalBrandPath('x'), '');
});

test('canonical 判定：四形态只有规范形态命中', () => {
  const canonical = '/product/phones.SN001';
  assert.equal(isCanonicalPath('/product/phones.SN001', canonical), true);
  assert.equal(isCanonicalPath('/product/123', canonical), false);
  assert.equal(isCanonicalPath('/product/SN001', canonical), false);
  assert.equal(isCanonicalPath('/item/SN001', canonical), false);
  assert.equal(isCanonicalPath('/product/wrong.SN001', canonical), false);
});

test('sitemap 分片计数与切片', () => {
  assert.equal(sitemapShardCount(0), 1);
  assert.equal(sitemapShardCount(5000), 1);
  assert.equal(sitemapShardCount(5001), 2);
  assert.equal(sitemapShardCount(12345), 3);
  const entries = Array.from({ length: 7 }, (_, i) => i);
  assert.deepEqual(sitemapShardSlice(entries, 0, 3), [0, 1, 2]);
  assert.deepEqual(sitemapShardSlice(entries, 2, 3), [6]);
  assert.deepEqual(sitemapShardSlice(entries, 9, 3), []);
});

test('lastUpdate 秒/毫秒双口径归一', () => {
  assert.equal(seoLastModified(1_700_000_000)?.getTime(), 1_700_000_000_000);
  assert.equal(seoLastModified(1_700_000_000_000)?.getTime(), 1_700_000_000_000);
  assert.equal(seoLastModified(null), undefined);
  assert.equal(seoLastModified(0), undefined);
});
