import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { cleanNumber, formatCode, askNumber } from '../src/login.js';

test('phone numbers are cleaned and checked', () => {
  assert.deepEqual(cleanNumber('+62 812-3456-7890'), { number: '6281234567890' });
  assert.match(cleanNumber('081234567890').error, /starts with 0/);
  assert.match(cleanNumber('12345').error, /full phone number/);
  assert.match(cleanNumber('').error, /No number/);
});

test('pairing codes are shown as XXXX-XXXX', () => {
  assert.equal(formatCode('ABCD1234'), 'ABCD-1234');
});

test('the console prompt asks again until the number is valid', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let shown = '';
  output.on('data', (d) => { shown += d; });
  const answer = askNumber({ input, output });
  input.write('0812345678\n');
  input.write('+1 555 123 4567\n');
  assert.equal(await answer, '15551234567');
  assert.match(shown, /starts with 0/);
});

test('no console input gives null', async () => {
  const input = new PassThrough();
  const answer = askNumber({ input, output: new PassThrough() });
  input.end();
  assert.equal(await answer, null);
});
