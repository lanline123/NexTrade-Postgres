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
