import { sepolia } from '@zama-fhe/sdk/chains';
import { describe, expect, it } from 'vitest';
import {
  API_KEY_HEADER,
  RELAYER_UPSTREAMS,
  downstreamHeaders,
  planRelayerRequest,
  upstreamHeaders,
  upstreamUrl,
} from '../../app/api/relayer/relayerProxy';

const SEPOLIA = '11155111';

describe('relayer upstreams', () => {
  it('match the SDK sepolia preset', () => {
    expect(RELAYER_UPSTREAMS[String(sepolia.id)]).toBe(sepolia.relayerUrl);
  });
});

describe('upstreamUrl', () => {
  it('maps the SDK paths onto the Zama relayer', () => {
    expect(upstreamUrl(SEPOLIA, ['v2', 'keyurl'], '')).toBe('https://relayer.testnet.zama.org/v2/keyurl');
    expect(upstreamUrl(SEPOLIA, ['v2', 'input-proof'], '')).toBe('https://relayer.testnet.zama.org/v2/input-proof');
    expect(upstreamUrl(SEPOLIA, ['v2', 'user-decrypt', 'job-123'], '')).toBe('https://relayer.testnet.zama.org/v2/user-decrypt/job-123');
  });
  it('keeps the query string', () => {
    expect(upstreamUrl(SEPOLIA, ['v2', 'keyurl'], '?zama-sdk=1&x=a%20b')).toBe('https://relayer.testnet.zama.org/v2/keyurl?zama-sdk=1&x=a%20b');
    expect(upstreamUrl(SEPOLIA, ['v2', 'keyurl'], '?')).toBe('https://relayer.testnet.zama.org/v2/keyurl');
  });
  it('maps the bare chain root', () => {
    expect(upstreamUrl(SEPOLIA, undefined, '')).toBe('https://relayer.testnet.zama.org/');
  });
  it('rejects unknown chains', () => {
    expect(upstreamUrl('1', ['v2', 'keyurl'], '')).toBeNull();
    expect(upstreamUrl('31337', ['v2', 'keyurl'], '')).toBeNull();
  });
  it('never leaves the relayer host or path', () => {
    expect(upstreamUrl(SEPOLIA, ['..', 'admin'], '')).toBeNull();
    expect(upstreamUrl(SEPOLIA, ['v2', '.', 'keyurl'], '')).toBeNull();
    expect(upstreamUrl(SEPOLIA, ['v2', ''], '')).toBeNull();
    // Encoded, so these stay single path segments on the relayer.
    expect(upstreamUrl(SEPOLIA, ['//evil.example', 'x'], '')).toBe('https://relayer.testnet.zama.org/%2F%2Fevil.example/x');
    expect(upstreamUrl(SEPOLIA, ['a/../../b'], '')).toBe('https://relayer.testnet.zama.org/a%2F..%2F..%2Fb');
  });
});

describe('upstreamHeaders', () => {
  it('forwards SDK headers, adds the key, strips the rest', () => {
    const h = upstreamHeaders(
      new Headers({
        'content-type': 'application/json',
        accept: 'application/json',
        'zama-sdk-name': '@fhevm/sdk',
        'zama-sdk-version': '0.13.2',
        'x-zama-sdk-telemetry': 'abc',
        cookie: 'session=secret',
        authorization: 'Bearer nope',
        origin: 'http://localhost:3000',
        host: 'localhost:3000',
        'x-api-key': 'client-supplied',
      }),
      'server-key',
    );
    expect(Object.fromEntries(h.entries())).toEqual({
      accept: 'application/json',
      'content-type': 'application/json',
      'x-api-key': 'server-key',
      'x-zama-sdk-telemetry': 'abc',
      'zama-sdk-name': '@fhevm/sdk',
      'zama-sdk-version': '0.13.2',
    });
    expect(API_KEY_HEADER).toBe('x-api-key');
  });
});

describe('downstreamHeaders', () => {
  it('keeps content-type and Retry-After, drops framing and cookies, defaults no-store', () => {
    const h = downstreamHeaders(
      new Headers({
        'content-type': 'application/json',
        'retry-after': '3',
        'content-encoding': 'gzip',
        'content-length': '120',
        'transfer-encoding': 'chunked',
        connection: 'keep-alive',
        'set-cookie': 'a=b',
      }),
    );
    expect(Object.fromEntries(h.entries())).toEqual({
      'cache-control': 'no-store',
      'content-type': 'application/json',
      'retry-after': '3',
    });
  });
});

describe('planRelayerRequest', () => {
  const req = (over: Partial<Parameters<typeof planRelayerRequest>[0]> = {}) => ({
    chainId: SEPOLIA,
    path: ['v2', 'input-proof'],
    search: '',
    method: 'POST',
    headers: new Headers({ 'content-type': 'application/json' }),
    ...over,
  });

  it('forwards with the key and a body for POST', () => {
    const plan = planRelayerRequest(req(), 'k');
    expect(plan).toMatchObject({ kind: 'forward', url: 'https://relayer.testnet.zama.org/v2/input-proof', hasBody: true });
    if (plan.kind === 'forward') expect(plan.headers.get('x-api-key')).toBe('k');
  });
  it('sends no body for GET polls', () => {
    expect(planRelayerRequest(req({ method: 'GET', path: ['v2', 'input-proof', 'j1'] }), 'k')).toMatchObject({ kind: 'forward', hasBody: false });
  });
  it('404s unknown chains (even without a key)', () => {
    expect(planRelayerRequest(req({ chainId: '1' }), undefined)).toMatchObject({ kind: 'reject', status: 404, body: { error: 'unsupported_chain' } });
  });
  it('forwards without a key (the testnet relayer accepts unauthenticated requests)', () => {
    const plan = planRelayerRequest(req(), undefined);
    expect(plan.kind).toBe('forward');
    if (plan.kind === 'forward') expect(plan.headers.has('x-api-key')).toBe(false);
  });
  it('refuses cross-site browser requests', () => {
    const headers = new Headers({ 'sec-fetch-site': 'cross-site' });
    expect(planRelayerRequest(req({ headers }), 'k')).toMatchObject({ kind: 'reject', status: 403 });
    expect(planRelayerRequest(req({ headers: new Headers({ 'sec-fetch-site': 'same-origin' }) }), 'k')).toMatchObject({ kind: 'forward' });
  });
  it('400s unsafe paths', () => {
    expect(planRelayerRequest(req({ path: ['..'] }), 'k')).toMatchObject({ kind: 'reject', status: 400 });
  });
});
