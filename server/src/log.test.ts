import { describe, expect, it } from 'vitest';
import { describeError, describeRequest } from './log';

describe('describeError', () => {
  it('drops query parameters from message, stack and causes, and every other property', () => {
    const cause = Object.assign(new Error('duplicate key'), { code: '23505', detail: 'Key (email)=(lan@example.com) already exists.' });
    const err = Object.assign(new Error('Failed query: insert into "user" values ($1)\nparams: lan@example.com,\nsecret-token', { cause }), { params: ['secret-token'] });
    const described = describeError(err);
    expect(JSON.stringify(described)).not.toMatch(/lan@example\.com|secret-token/);
    expect(described).toMatchObject({ type: 'Error', message: 'Failed query: insert into "user" values ($1)', cause: { message: 'duplicate key', code: '23505' } });
    expect(described.stack).toMatch(/log\.test/);
  });

  it('never prints a thrown non-error', () => {
    expect(JSON.stringify(describeError('secret-token'))).not.toContain('secret-token');
  });
});

it('describeRequest leaves the query string out', () => {
  expect(describeRequest({ method: 'GET', url: '/api/auth/verify-email?token=abc', host: 'h', ip: '127.0.0.1' })).toEqual({
    method: 'GET',
    url: '/api/auth/verify-email',
    host: 'h',
    remoteAddress: '127.0.0.1',
  });
});
