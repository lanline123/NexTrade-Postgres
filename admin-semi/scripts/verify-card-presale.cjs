// Run from the repository root with @electric-sql/pglite 0.6.4 available on NODE_PATH.
// Runs the repository SQL against a disposable in-memory PostgreSQL database.
const { PGlite } = require('@electric-sql/pglite'),
  fs = require('fs'),
  assert = require('node:assert/strict');
const r = (f) => fs.readFileSync('rust/' + f, 'utf8'),
  code = r('crates/infrastructure/src/db/repo/catalog/upstream_source.rs');
const sql = Array.from(
  code
    .slice(
      code.indexOf('pub async fn restock_available'),
      code.indexOf('pub async fn deliver_local'),
    )
    .matchAll(/sqlx::query(?:_scalar)?\((?:r#)?"([\s\S]*?)"#?\)/g),
  (m) => m[1],
);
(async () => {
  let db = new PGlite(),
    q = async (i, ...v) => await db.query(sql[i], v),
    rows = async (i, ...v) => (await q(i, ...v)).rows.map((x) => Object.values(x)[0]);
  await db.exec(`CREATE TABLE product(product_id int,product_type smallint,sale_mode smallint);
CREATE TABLE product_presale(product_id int, sale_mode smallint,status smallint,delivery_type smallint,delivery_date int,delivery_relative_days smallint, delivery_relative_hours smallint);
CREATE TABLE "order"(order_id int,pay_status smallint,order_status smallint,is_del smallint,unpaid_amount numeric,pay_time int);
CREATE TABLE order_item(item_id int,sku_id int);
CREATE TABLE upstream_order_log(id int,local_order_id int,order_item_id int,quantity int,status varchar(24),fulfillment_type varchar(16),update_time bigint);
INSERT INTO product VALUES(1,3,2); INSERT INTO product_presale VALUES(1,2,1,3,null,0,0);
INSERT INTO "order" VALUES (1,2,1,0,0,200),(2,2,1,0,0,100),(3,1,0,0,30,0),(4,2,1,0,0,99),(5,2,1,0,0,98);
INSERT INTO order_item SELECT i,8 FROM generate_series(1,5)i;
INSERT INTO upstream_order_log SELECT i,i,i,1,'awaiting_payment','stock',0 FROM generate_series(1,5)i;`);
  for (let j = 0; j < 2; j++) await db.exec(r('migrations/106_card_presale.sql'));
  await db.exec('UPDATE product_presale SET restock_limit=4');
  assert.deepEqual(await rows(1, 1, 2, true), [4]);
  for (let i = 1; i <= 3; i++) await q(2, 1, i);
  await db.exec('UPDATE product_presale SET restock_mode=2');
  await q(2, 1, 4);
  assert.deepEqual(await rows(0, 1), [0]);
  assert.deepEqual(await rows(3, 1), [4]);
  await db.exec('UPDATE product_presale SET delivery_type=2,delivery_date=900');
  await q(2, 1, 5);
  await q(4, null);
  assert.deepEqual(await rows(5, 300), [2]);
  assert.equal((await q(6, 3, 'awaiting_payment', 300)).affectedRows, 0);
  assert.equal((await q(6, 5, 'wait_date', 300)).affectedRows, 0);
  assert.equal((await q(6, 4, 'wait_admin', 300)).affectedRows, 1);
  assert.equal((await q(6, 4, 'wait_admin', 300)).affectedRows, 0);
  await q(7, 4);
  assert.equal((await q(6, 2, 'wait_stock', 300)).affectedRows, 1);
  assert.deepEqual(await rows(5, 400), []);
  await db.exec(
    'UPDATE upstream_order_log SET status=\'completed\' WHERE id=2;UPDATE "order" SET order_status=3 WHERE order_id=3;UPDATE product_presale SET delivery_type=3',
  );
  assert.deepEqual(await rows(0, 1), [2]);
  assert.deepEqual(await rows(5, 900), [5, 1]);
  assert.deepEqual(await rows(8, 1), [1]);
  console.log(
    'PASS quota, cancellation, FIFO, unpaid/deposit hold, manual claim, duplicate prevention, schedule',
  );
  await db.close();
})().catch((e) => {
  console.error(e.message, e.query);
  process.exitCode = 1;
});
