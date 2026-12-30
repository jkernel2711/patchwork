import test from 'node:test';
import assert from 'node:assert/strict';
import { toRecords } from '../src/import.js';

test('simple file', () => {
  assert.deepEqual(toRecords('name,age\nAda,36\nBob,\n'), [{ name: 'Ada', age: '36' }, { name: 'Bob', age: '' }]);
});

test('empty file', () => assert.deepEqual(toRecords(''), []));
