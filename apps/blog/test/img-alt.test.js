const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { assertImageAlternatives, imagesWithoutAlt } = require('../../../test/image-alt-check.js');

test('rejects missing and blank alternatives without mistaking other attributes for alt', () => {
  assert.deepEqual(imagesWithoutAlt(`
    <img src="missing" data-alt="Not an alt attribute">
    <img src="empty" alt="">
    <img src="spaces" alt=' \t\n '>
    <img src="entities" alt="&nbsp;&#32;">
    <img src="valid" title="1 > 0" alt="Una collina">
    <!-- <img src="comment"> -->
  `), ['missing', 'empty', 'spaces', 'entities']);
});

test('every generated blog image has nonblank alt text', () => {
  assertImageAlternatives(path.join(__dirname, '../_site'));
});
