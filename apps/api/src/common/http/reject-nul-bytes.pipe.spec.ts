import { BadRequestException } from '@nestjs/common';
import { RejectNulBytesPipe } from './reject-nul-bytes.pipe';

/** TTW-373: Postgres refuses a NUL byte; the API answers 400 before any service runs. */
describe('RejectNulBytesPipe', () => {
  const pipe = new RejectNulBytesPipe();
  const param = { type: 'param', data: 'id' } as const;
  const query = { type: 'query' } as const;
  const body = { type: 'body' } as const;

  it('lets ordinary input through, unchanged', () => {
    const value = {
      a: 'x',
      n: 3,
      ok: true,
      none: null,
      list: ['a', { b: 'c' }],
    };
    expect(pipe.transform(value, body)).toBe(value);
    expect(pipe.transform('abc-123', param)).toBe('abc-123');
    expect(pipe.transform(undefined, query)).toBeUndefined();
    expect(pipe.transform('', param)).toBe('');
  });

  it('refuses a NUL byte in a path value or a query value', () => {
    expect(() => pipe.transform('a\u0000b', param)).toThrow(
      BadRequestException,
    );
    expect(() => pipe.transform({ q: 'a\u0000' }, query)).toThrow(
      BadRequestException,
    );
  });

  it('refuses a NUL byte in a body: a field, a key, a list, deep inside', () => {
    expect(() => pipe.transform({ email: 'a\u0000@b.c' }, body)).toThrow(
      BadRequestException,
    );
    expect(() => pipe.transform({ 'ke\u0000y': 1 }, body)).toThrow(
      BadRequestException,
    );
    expect(() => pipe.transform(['ok', ['x\u0000']], body)).toThrow(
      BadRequestException,
    );
    expect(() =>
      pipe.transform({ a: { b: [{ c: 'd\u0000' }] } }, body),
    ).toThrow(BadRequestException);
  });

  it('says nothing about the input', () => {
    try {
      pipe.transform('secret\u0000value', param);
      throw new Error('should have thrown');
    } catch (error) {
      const text = JSON.stringify((error as BadRequestException).getResponse());
      expect(text).not.toContain('secret');
      expect(text).toContain('not allowed');
    }
  });

  it('does not check arguments that are not request input', () => {
    expect(pipe.transform('a\u0000', { type: 'custom' })).toBe('a\u0000');
  });

  it('finds a NUL byte at the bottom of a very deep object without overflowing the stack', () => {
    let deep: Record<string, unknown> = { leaf: 'x\u0000' };
    for (let i = 0; i < 50_000; i += 1) deep = { next: deep };
    expect(() => pipe.transform(deep, body)).toThrow(BadRequestException);
  });

  it('finds a NUL byte in a cyclic object', () => {
    const a: Record<string, unknown> = { name: 'x\u0000' };
    a.self = a;
    expect(() => pipe.transform(a, body)).toThrow(BadRequestException);
  });

  it('refuses a NUL byte in a query key', () => {
    expect(() => pipe.transform({ 'a\u0000': '1' }, query)).toThrow(
      BadRequestException,
    );
  });

  it('handles a cyclic object without looping', () => {
    const a: Record<string, unknown> = { name: 'x' };
    a.self = a;
    expect(pipe.transform(a, body)).toBe(a);
  });
});
