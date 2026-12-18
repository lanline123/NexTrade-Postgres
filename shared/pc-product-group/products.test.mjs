import test from 'node:test';
import assert from 'node:assert/strict';
import { orderedProducts, productGroupColumns, productGroupTabQuery, selectedIds } from './products.ts';

test('旧版手选清单兼容字符串和 id，不显示演示商品', () => {
  const group = { productList: [{ productId: '9' }, { id: 2 }, { productId: 0 }, { productId: 2 }] };
  assert.deepEqual(selectedIds(group), [9, 2]);
  assert.equal(productGroupTabQuery(group, 4), 'ids=9%2C2&size=2');
});

test('按拖排顺序展示接口实际返回的商品，不补回下架项', () => {
  const group = { productIds: [3, 5, 2], productList: [{ productId: 5 }] };
  const rows = [{ productId: 2 }, { id: '3' }, { id: 4 }];
  assert.deepEqual(orderedProducts(group, rows), [rows[1], rows[0]]);
  assert.deepEqual(orderedProducts(group, []), []);
});

test('动态分组和全部商品按列数取三行，忽略暂存的手选清单', () => {
  for (const [listStyle, columns] of [[4, 4], ['6', 5], [7, 6]]) {
    assert.equal(productGroupColumns({ listStyle }), columns);
    const group = { sourceType: 'productGroup', productGroupId: 7, productIds: [2] };
    const rows = [{ productId: 1 }, { productId: 2 }];
    const base = `page=1&size=${columns * 3}`;
    assert.equal(productGroupTabQuery(group, columns), base + '&productGroupId=7');
    assert.equal(productGroupTabQuery({ ...group, sourceType: 'all' }, columns), base);
    assert.deepEqual(orderedProducts(group, rows), rows);
  }
});

test('未绑定分组和空清单不发请求', () => {
  assert.equal(productGroupTabQuery({ sourceType: 'productGroup', productList: [{ id: 9 }] }, 4), null);
  assert.equal(productGroupTabQuery({ productList: [] }, 4), null);
  assert.equal(productGroupTabQuery(undefined, 4), null);
});

test('按分类/按标签动态取数，忽略手选清单', () => {
  const rows = [{ productId: 1 }];
  assert.equal(productGroupTabQuery({ sourceType: 'category', productCategoryId: 9, productIds: [2] }, 4), 'page=1&size=12&categoryId=9');
  assert.equal(productGroupTabQuery({ sourceType: 'category' }, 4), null);
  assert.equal(productGroupTabQuery({ sourceType: 'tag', productTag: 'hot' }, 5), 'page=1&size=15&introType=hot');
  assert.equal(productGroupTabQuery({ sourceType: 'tag' }, 5), 'page=1&size=15&introType=best');
  assert.deepEqual(selectedIds({ sourceType: 'category', productIds: [2] }), []);
  assert.deepEqual(orderedProducts({ sourceType: 'tag', productIds: [2] }, rows), rows);
});
