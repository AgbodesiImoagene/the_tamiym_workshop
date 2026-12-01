import {
  assertPublicHostnameOrIp,
  isBlockedHostname,
  SafeRemoteFetchError,
  SafeRemoteMediaFetcher,
} from './safe-remote-fetch';

jest.mock('undici', () => ({
  Agent: jest.fn().mockImplementation(() => ({
    close: jest.fn().mockResolvedValue(undefined),
  })),
  request: jest.fn(),
}));

jest.mock('node:dns/promises', () => ({
  lookup: jest.fn(),
}));

import { Agent, request } from 'undici';
import * as dns from 'node:dns/promises';

describe('safe-remote-fetch host classification', () => {
  const blocked = [
    '127.0.0.1',
    '10.0.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '::1',
    'fc00::1',
    'fd00::1',
    '100.64.1.1',
    'localhost',
    'metadata.google.internal',
    '[::1]',
  ];

  it.each(blocked)('blocks %s', (host) => {
    expect(isBlockedHostname(host)).toBe(true);
    expect(() => assertPublicHostnameOrIp(host)).toThrow(SafeRemoteFetchError);
  });

  it('allows a public IPv4 literal', () => {
    expect(isBlockedHostname('8.8.8.8')).toBe(false);
    expect(() => assertPublicHostnameOrIp('8.8.8.8')).not.toThrow();
  });

  it('allows a public hostname (DNS checked later)', () => {
    expect(isBlockedHostname('cdn.example.com')).toBe(false);
  });

  it('blocks IPv4-mapped private addresses', () => {
    expect(isBlockedHostname('::ffff:10.0.0.1')).toBe(true);
  });
});

describe('SafeRemoteMediaFetcher', () => {
  const dnsLookup = dns.lookup as jest.MockedFunction<typeof dns.lookup>;
  const undiciRequest = request as jest.MockedFunction<typeof request>;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('denies redirects that land on a private IP', async () => {
    dnsLookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never);

    undiciRequest.mockResolvedValue({
      statusCode: 302,
      headers: { location: 'http://127.0.0.1/secret.png' },
      body: { resume: jest.fn() },
    } as never);

    const onDenied = jest.fn();
    const fetcher = new SafeRemoteMediaFetcher({ onDenied });

    await expect(
      fetcher.fetch('https://example.com/image.png'),
    ).rejects.toMatchObject({
      reason: 'blocked_host',
    });
    expect(onDenied).toHaveBeenCalledWith('blocked_host');
  });

  it('denies when DNS resolves any private address', async () => {
    dnsLookup.mockResolvedValue([
      { address: '1.2.3.4', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ] as never);

    const onDenied = jest.fn();
    const fetcher = new SafeRemoteMediaFetcher({ onDenied });

    await expect(
      fetcher.fetch('https://evil.example/image.png'),
    ).rejects.toMatchObject({
      reason: 'dns_blocked',
    });
    expect(onDenied).toHaveBeenCalledWith('dns_blocked');
    expect(undiciRequest).not.toHaveBeenCalled();
  });

  it('denies content-length above maxBytes and records deny metric', async () => {
    dnsLookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never);

    undiciRequest.mockResolvedValue({
      statusCode: 200,
      headers: { 'content-length': String(2 * 1024 * 1024) },
      body: { resume: jest.fn() },
    } as never);

    const onDenied = jest.fn();
    const fetcher = new SafeRemoteMediaFetcher({
      maxBytes: 1024,
      onDenied,
    });

    await expect(
      fetcher.fetch('https://example.com/huge.png'),
    ).rejects.toMatchObject({ reason: 'oversize' });
    expect(onDenied).toHaveBeenCalledWith('oversize');
  });

  it('denies when streamed body exceeds maxBytes', async () => {
    dnsLookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never);

    function* oversized() {
      yield Buffer.alloc(600);
      yield Buffer.alloc(600);
    }

    undiciRequest.mockResolvedValue({
      statusCode: 200,
      headers: {},
      body: oversized(),
    } as never);

    const onDenied = jest.fn();
    const fetcher = new SafeRemoteMediaFetcher({
      maxBytes: 1000,
      onDenied,
    });

    await expect(
      fetcher.fetch('https://example.com/stream.png'),
    ).rejects.toMatchObject({ reason: 'oversize' });
    expect(onDenied).toHaveBeenCalledWith('oversize');
  });

  it('denies when redirect hop count is exceeded', async () => {
    dnsLookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never);

    undiciRequest.mockResolvedValue({
      statusCode: 302,
      headers: { location: 'https://example.com/next.png' },
      body: { resume: jest.fn() },
    } as never);

    const onDenied = jest.fn();
    const fetcher = new SafeRemoteMediaFetcher({
      maxRedirects: 0,
      onDenied,
    });

    await expect(
      fetcher.fetch('https://example.com/image.png'),
    ).rejects.toMatchObject({ reason: 'redirect_limit' });
    expect(onDenied).toHaveBeenCalledWith('redirect_limit');
  });

  it('denies non-http(s) schemes', async () => {
    const onDenied = jest.fn();
    const fetcher = new SafeRemoteMediaFetcher({ onDenied });

    await expect(fetcher.fetch('file:///etc/passwd')).rejects.toMatchObject({
      reason: 'bad_protocol',
    });
    expect(onDenied).toHaveBeenCalledWith('bad_protocol');
    expect(undiciRequest).not.toHaveBeenCalled();
  });

  it('returns buffer for a successful public fetch', async () => {
    dnsLookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ] as never);

    function* body() {
      yield Buffer.from('png-bytes');
    }

    undiciRequest.mockResolvedValue({
      statusCode: 200,
      headers: { 'content-type': 'image/png' },
      body: body(),
    } as never);

    const fetcher = new SafeRemoteMediaFetcher({ maxBytes: 1024 });
    const result = await fetcher.fetch('https://example.com/ok.png');
    expect(result.buffer.toString()).toBe('png-bytes');
    expect(result.contentType).toBe('image/png');
  });

  describe('Host header (TTW-298)', () => {
    async function hostSentFor(url: string): Promise<string> {
      dnsLookup.mockResolvedValue([
        { address: '93.184.216.34', family: 4 },
      ] as never);
      function* body() {
        yield Buffer.from('png-bytes');
      }
      undiciRequest.mockResolvedValue({
        statusCode: 200,
        headers: { 'content-type': 'image/png' },
        body: body(),
      } as never);
      await new SafeRemoteMediaFetcher({ maxBytes: 1024 }).fetch(url);
      const options = undiciRequest.mock.calls[0][1] as {
        headers: { host: string };
      };
      return options.headers.host;
    }

    it('keeps a non-default port, so a virtual host answers for the right site', async () => {
      await expect(
        hostSentFor('https://example.com:8443/ok.png'),
      ).resolves.toBe('example.com:8443');
    });

    it('sends the bare host name for the default port', async () => {
      await expect(hostSentFor('https://example.com/ok.png')).resolves.toBe(
        'example.com',
      );
      jest.clearAllMocks();
      await expect(hostSentFor('https://example.com:443/ok.png')).resolves.toBe(
        'example.com',
      );
    });
  });

  describe('pinned lookup handed to undici (TTW-298)', () => {
    type Lookup = (
      hostname: string,
      options: { all?: boolean },
      callback: (...args: unknown[]) => void,
    ) => void;

    async function pinnedLookup(
      record: { address: string; family: number } = {
        address: '93.184.216.34',
        family: 4,
      },
    ): Promise<Lookup> {
      dnsLookup.mockResolvedValue([record] as never);
      function* body() {
        yield Buffer.from('png-bytes');
      }
      undiciRequest.mockResolvedValue({
        statusCode: 200,
        headers: { 'content-type': 'image/png' },
        body: body(),
      } as never);
      await new SafeRemoteMediaFetcher({ maxBytes: 1024 }).fetch(
        'https://example.com/ok.png',
      );
      const agentOptions = (Agent as unknown as jest.Mock).mock.calls[0][0] as {
        connect: { lookup: Lookup };
      };
      return agentOptions.connect.lookup;
    }

    it('answers a list when Node asks for every address (Node 20+, all: true)', async () => {
      const lookup = await pinnedLookup();
      const callback = jest.fn();

      lookup('example.com', { all: true }, callback);

      expect(callback).toHaveBeenCalledWith(null, [
        { address: '93.184.216.34', family: 4 },
      ]);
    });

    it('answers one address when Node asks for a single one', async () => {
      const lookup = await pinnedLookup();
      const callback = jest.fn();

      lookup('example.com', {}, callback);

      expect(callback).toHaveBeenCalledWith(null, '93.184.216.34', 4);
    });

    it('answers one address when Node passes no options at all', async () => {
      const lookup = await pinnedLookup();
      const callback = jest.fn();

      lookup('example.com', undefined as never, callback);

      expect(callback).toHaveBeenCalledWith(null, '93.184.216.34', 4);
    });

    it('keeps the checked IPv6 address and its family in the list', async () => {
      const lookup = await pinnedLookup({
        address: '2606:2800:220:1:248:1893:25c8:1946',
        family: 6,
      });
      const callback = jest.fn();

      lookup('example.com', { all: true }, callback);

      expect(callback).toHaveBeenCalledWith(null, [
        { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
      ]);
    });
  });
});
