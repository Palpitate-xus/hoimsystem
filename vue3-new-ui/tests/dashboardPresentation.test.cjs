'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/views/index/dashboardPresentation.js'), 'utf8');
const { money, metricValue, comparison, allowedDestinations } = new Function(source.replace(/^export /gm, '') + '\nreturn {money,metricValue,comparison,allowedDestinations};')();

test('cash amounts keep decimal precision beyond JavaScript safe integers', () => {
  assert.equal(money('9007199254740993.12'), '9,007,199,254,740,993.12');
  assert.equal(money('-12345.60'), '-12,345.60');
  assert.equal(money('0'), '0.00');
  for (const invalid of [null, undefined, '', 'NaN', 'Infinity', '<svg>', '12.345']) assert.equal(money(invalid), '—');
});

test('unknown metrics stay unknown and actual zero is visible', () => {
  for (const value of [null, undefined, '', NaN]) assert.equal(metricValue({ value, unit: '人' }), '—');
  assert.equal(metricValue({ value: 0, unit: '人' }), '0');
  assert.equal(metricValue({ value: '12345.60', unit: '元' }), '¥12,345.60');
  assert.equal(metricValue({ value: 37.5, unit: '%' }), '37.5');
});

test('day comparison handles missing, zero and negative baselines without invented rates', () => {
  assert.equal(comparison({value: null, previous: 5}), null);
  assert.equal(comparison({value: 5, previous: null}), null);
  assert.deepEqual(comparison({value: 5, previous: 0}), {direction: 'flat', label: '昨日为 0'});
  assert.deepEqual(comparison({value: 20, previous: 16}), {direction: 'up', label: '+25%'});
  assert.deepEqual(comparison({value: -5, previous: -10}), {direction: 'up', label: '+50%'});
  assert.deepEqual(comparison({value: 0, previous: 0}), {direction: 'flat', label: '与昨日持平'});
});

test('shortcuts respect denied ancestors, exact route denies, hidden pages and parent role gates', () => {
  const tree = [{path:'/care',name:'Care',meta:{permissions:['doctor']},children:[
    {path:'records',name:'Records',meta:{title:'病历'}},
    {path:'dispense',name:'Dispense'},
    {path:'hidden',name:'Hidden',hidden:true}
  ]}];
  assert.deepEqual([...allowedDestinations(tree, ['patient']).keys()], []);
  assert.deepEqual([...allowedDestinations(tree, ['doctor'], ['Care']).keys()], []);
  const visible = allowedDestinations(tree, ['doctor'], ['Dispense']);
  assert.deepEqual([...visible.keys()], ['Records']);
  assert.deepEqual(visible.get('Records'), {name:'Records',path:'/care/records',title:'病历'});
});
