import { describe, expect, it } from 'vitest';
import { isValidDisplayName, isValidEmail, isValidPassword, parseAuthUser, safeCallback } from './auth';

describe('safeCallback (AD-17)', () => {
  it.each(['/#/signin', '/#/library', '/#/', '/#/lesson/dem-phach', '/#/a_b-c/1'])('keeps %s', (value) => {
    expect(safeCallback(value)).toBe(value);
  });

  it.each([
    'https://evil.example/#/signin',
    '//evil.example/#/signin',
    '/#/signin?next=x',
    '/#/Signin',
    '/#/song/starter:trong-com',
    '/#/signin\n',
    '/evil#/signin',
    '#/signin',
    '',
    undefined,
    ['/#/signin'],
  ])('sends %j to the Library', (value) => {
    expect(safeCallback(value)).toBe('/#/library');
  });
});

describe('form rules', () => {
  it('accepts ordinary addresses only', () => {
    for (const good of ['lan@example.com', 'lan.nguyen+sao@mail.example.vn']) expect(isValidEmail(good), good).toBe(true);
    for (const bad of ['', 'lan', 'lan@', 'lan@host', 'a b@example.com', 'a..b@example.com', `${'a'.repeat(250)}@example.com`]) {
      expect(isValidEmail(bad), bad).toBe(false);
    }
  });

  it('passwords are 8 to 128 characters', () => {
    expect([7, 8, 128, 129].map((n) => isValidPassword('x'.repeat(n)))).toEqual([false, true, true, false]);
  });

  it('display names are 1 to 60 characters once trimmed', () => {
    expect(['', '   ', 'Lan', 'x'.repeat(60), 'x'.repeat(61)].map(isValidDisplayName)).toEqual([false, false, true, true, false]);
  });

  it('parseAuthUser keeps id, email and name and nothing else', () => {
    expect(parseAuthUser({ id: 'u', email: 'a@b.vn', name: 'Lan', token: 'secret' })).toEqual({ id: 'u', email: 'a@b.vn', name: 'Lan' });
    for (const bad of [null, 'x', {}, { id: '', email: 'a', name: 'b' }, { id: 1, email: 'a', name: 'b' }]) expect(parseAuthUser(bad)).toBeNull();
  });
});
