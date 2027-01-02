import { expect, it } from 'vitest';
import { nodReader } from '../../src/client/lib/tilt';

it('reads a nod once, and only after the phone has been upright', () => {
  const read = nodReader();
  expect([9.8, 8, 2, -5, -8, -9.8, -6, -2, 8, 9, 0, -9].map(read)).toEqual([null, null, null, null, 'got', null, null, null, 'pass', null, null, 'got']);
});
