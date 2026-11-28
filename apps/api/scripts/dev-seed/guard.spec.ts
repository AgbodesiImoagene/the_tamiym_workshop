import { assertDevDatabase } from './guard';

const url = (host: string, name: string, query = '') =>
  `postgresql://postgres:secret@${host}:5432/${name}${query}`;

describe('assertDevDatabase (TTW-276)', () => {
  it.each([
    url('localhost', 'tamiym_workshop_dev', '?schema=public'),
    url('127.0.0.1', 'tamiym_workshop_dev'),
    url('localhost', 'tamiym_workshop_ttw276_dev'),
    // 63 bytes: the longest name PostgreSQL keeps whole.
    url('localhost', `${'x'.repeat(59)}_dev`),
  ])('accepts a local _dev database: %s', (databaseUrl) => {
    expect(() => assertDevDatabase(databaseUrl)).not.toThrow();
  });

  it.each([
    ['the shared test database', url('localhost', 'tamiym_workshop_test')],
    ['a database with no suffix', url('localhost', 'tamiym_workshop')],
    ['_dev in the middle of the name', url('localhost', 'tamiym_dev_prod')],
    [
      '_dev only in the query string',
      url('localhost', 'tamiym_workshop', '?schema=x_dev'),
    ],
    ['a remote host', url('db.example.com', 'tamiym_workshop_dev')],
    // `pg` keeps the brackets in the host name and cannot connect to it.
    ['the IPv6 loopback address', url('[::1]', 'tamiym_workshop_dev')],
    [
      'a host overridden in the query string',
      url('localhost', 'tamiym_workshop_dev', '?host=db.example.com'),
    ],
    [
      'a hostaddr in the query string',
      url('localhost', 'tamiym_workshop_dev', '?hostaddr=10.0.0.1'),
    ],
    ['a nested path', url('localhost', 'prod/tamiym_workshop_dev')],
    [
      // PostgreSQL reads the database name up to the NUL byte.
      'a NUL byte that cuts the name short',
      url('localhost', 'tamiym_workshop_test%00application_name%00x_dev'),
    ],
    ['an encoded character in the name', url('localhost', 'tamiym%5Fdev')],
    [
      'a query parameter other than the schema',
      url('localhost', 'tamiym_workshop_dev', '?application_name=x'),
    ],
    ['a leading space', ` ${url('localhost', 'tamiym_workshop_dev')}`],
    ['an inner space', url('localhost', 'tamiym workshop_dev')],
    ['a name PostgreSQL would cut', url('localhost', `${'x'.repeat(60)}_dev`)],
    [
      // `pg` then re-encodes the text and reads another host from it.
      'a control character before the URL',
      `\u0001${url('localhost', 'tamiym_workshop_dev', '?schema=%zz')}`,
    ],
    [
      'a delete character',
      url('localhost', 'tamiym_workshop_dev', '?schema=\u007f'),
    ],
    [
      'a character outside ASCII',
      url('localhost', 'tamiym_workshop_dev', '?schema=é'),
    ],
    ['another protocol', 'mysql://root@localhost/tamiym_workshop_dev'],
    ['text that is not a URL', 'tamiym_workshop_dev'],
    ['an empty value', ''],
  ])('refuses %s', (_label, databaseUrl) => {
    expect(() => assertDevDatabase(databaseUrl)).toThrow(/Refusing/);
  });

  it('does not put the password in the error message', () => {
    let message = '';
    try {
      assertDevDatabase(url('localhost', 'tamiym_workshop'));
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/Refusing/);
    expect(message).not.toContain('secret');
  });
});
