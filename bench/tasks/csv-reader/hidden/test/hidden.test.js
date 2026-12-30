import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRows } from '../src/csv.js';
test('comma', () => assert.deepEqual(parseRows('a,"b,c",d'), [['a', 'b,c', 'd']]));
test('line break', () => assert.deepEqual(parseRows('"a\nb",c\nd,e\n'), [['a\nb', 'c'], ['d', 'e']]));
test('quotes', () => assert.deepEqual(parseRows('"say ""hi""",""'), [['say "hi"', '']]));
test('crlf', () => assert.deepEqual(parseRows('a,b\r\nc,"d"\r\n'), [['a', 'b'], ['c', 'd']]));
