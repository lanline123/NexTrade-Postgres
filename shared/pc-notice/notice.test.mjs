// Run with Node 22.6+ and --experimental-strip-types --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { noticeData, noticeHref, noticeItems } from './notice.ts';

test('single announcements keep saved colors, dimensions and explicit zeros', () => {
  const legacy = { text: '公告', boxPadding: 10, frame: { itemHeight: 46, boxPadding: 0, itemBackgroundColor: '#def' } };
  const view = noticeData(legacy);
  assert.equal(view.items[0].text, '公告');
  assert.equal(view.outer.padding, '5px 0px 5px');
  assert.equal(view.bar.backgroundColor, '#def');
  assert.equal(view.bar.height, 46);
  assert.equal(view.mode, 'static');
  assert.equal(view.showIcon, false);
  assert.equal(noticeData({ ...legacy, icoPic: { picThumb: 'icon.png' } }).icon, 'icon.png');
});

test('empty rows remain editable, static shows the first valid entry and rotation skips empty rows', () => {
  const data = { text: 'old', noticeList: [{ text: ' ' }, { picTitle: 'A', picLink: '/cart' }, { text: 'B' }] };
  assert.equal(noticeItems(data).length, 3);
  assert.equal(noticeData(data).items.length, 1);
  assert.equal(noticeData(data).items[0].link, '/cart');
  assert.deepEqual(noticeData({ ...data, playMode: 'vertical' }).items.map(item => item.text), ['A', 'B']);
  assert.equal(noticeData({ text: 'A', playMode: 'vertical' }).mode, 'static');
  assert.equal(noticeData({ text: 'A', playMode: 'horizontal' }).mode, 'horizontal');
  assert.equal(noticeData({ noticeList: [], text: '' }).items.length, 0);
});

test('themes, icon visibility, timing and more link are independent', () => {
  const data = { template: 'marketing', text: 'A', interval: 50, speed: -10, showMore: 1 };
  const view = noticeData(data);
  assert.equal(view.builtInIcon, true);
  assert.equal(view.bar.height, 40);
  assert.equal(view.bar.borderRadius, 6);
  assert.match(view.bar.backgroundColor, /--main-bg/);
  assert.equal(view.interval, 30);
  assert.equal(view.speed, 20);
  assert.equal(view.more, null);
  const changed = noticeData({ ...data, showIcon: 0, moreLink: { path: 'decorate', id: 10 } });
  assert.equal(changed.builtInIcon, false);
  assert.equal(noticeHref(changed.more, String), '/activity?id=10');
  assert.equal(noticeHref({}, String), '');
  assert.equal(noticeHref({ link: '/cart' }, String), '/cart');
});
