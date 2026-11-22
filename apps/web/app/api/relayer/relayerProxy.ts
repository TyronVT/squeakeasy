// Relayer proxy mapping (M8, Sepolia): the browser SDK talks to /api/relayer/<chainId>/<path>, and we
// forward to Zama's hosted relayer with the API key from the server env. Pure: no Next, no fetch, so
// it is unit-tested (src/server/relayerProxy.test.ts).
//
// Verified against @zama-fhe/sdk 3.8.0 / @fhevm/sdk 0.13.2:
//  - upstream: the `sepolia` chain preset's relayerUrl, https://relayer.testnet.zama.org; the SDK
//    appends v2/keyurl, v2/input-proof, v2/public-decrypt, v2/user-decrypt, v3/user-decrypt,
//    v2/delegated-user-decrypt (POST to start a job, GET <path>/<jobId> to poll it);
//  - auth: `ApiKeyHeader` → the `x-api-key` request header (the only form Zama's hosted relayer
//    accepts; core/types/auth.ts in @fhevm/sdk, and the SDK's Authentication guide);
//  - the SDK sends `zama-sdk-name` / `zama-sdk-version` and telemetry `x-zama-sdk-*` headers, and
//    reads `Retry-After` from job-poll responses.

/** Chains we proxy, and Zama's relayer for each (keep in step with `@zama-fhe/sdk/chains`). */
export const RELAYER_UPSTREAMS: Readonly<Record<string, string>> = {
  '11155111': 'https://relayer.testnet.zama.org',
};

/** Server-only env var holding the Zama relayer API key (never NEXT_PUBLIC_). */
export const API_KEY_ENV = 'ZAMA_RELAYER_API_KEY';
export const API_KEY_HEADER = 'x-api-key';

/** Request headers the relayer needs from the browser; everything else (cookies, auth, origin…) stays here. */
const PASS_REQUEST = new Set(['accept', 'content-type', 'zama-sdk-name', 'zama-sdk-version']);
const PASS_REQUEST_PREFIX = 'x-zama-sdk-';

/**
 * Response headers we don't copy back: hop-by-hop ones, and the body framing ones (fetch already
 * decoded the body, so the upstream content-encoding/length would lie about the stream we send).
 */
const DROP_RESPONSE = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
  'set-cookie',
]);

export interface ProxyInput {
  chainId: string;
  /** Path segments after the chain id (decoded, as Next hands them over). */
  path: readonly string[] | undefined;
  /** `?a=b` or ''. */
  search: string;
  method: string;
  headers: Headers;
}

export type ProxyPlan =
  | { kind: 'reject'; status: number; body: { error: string; message: string } }
  | { kind: 'forward'; url: string; headers: Headers; hasBody: boolean };

/** Upstream URL for a proxied path, or null when the chain isn't proxied or the path is unsafe. */
export function upstreamUrl(chainId: string, path: readonly string[] | undefined, search: string): string | null {
  const base = RELAYER_UPSTREAMS[chainId];
  if (!base) return null;
  const segs = path ?? [];
  // No dot segments or empty segments: the joined path must stay under the relayer base.
  if (segs.some((s) => s === '' || s === '.' || s === '..')) return null;
  const root = new URL(base.endsWith('/') ? base : `${base}/`);
  const url = new URL(segs.map(encodeURIComponent).join('/'), root);
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return null;
  url.search = search && search !== '?' ? search : '';
  return url.toString();
}

/** Headers for the upstream request: the allow-listed browser headers plus our API key (if any). */
export function upstreamHeaders(incoming: Headers, apiKey: string | undefined): Headers {
  const out = new Headers();
  incoming.forEach((value, name) => {
    const n = name.toLowerCase();
    if (PASS_REQUEST.has(n) || n.startsWith(PASS_REQUEST_PREFIX)) out.set(n, value);
  });
  if (apiKey) out.set(API_KEY_HEADER, apiKey);
  return out;
}

/** Headers for the response back to the browser. */
export function downstreamHeaders(upstream: Headers): Headers {
  const out = new Headers();
  upstream.forEach((value, name) => {
    if (!DROP_RESPONSE.has(name.toLowerCase())) out.set(name, value);
  });
  if (!out.has('cache-control')) out.set('cache-control', 'no-store');
  return out;
}

/** Decide what to do with one browser request. */
export function planRelayerRequest(input: ProxyInput, apiKey: string | undefined): ProxyPlan {
  if (!RELAYER_UPSTREAMS[input.chainId]) {
    return {
      kind: 'reject',
      status: 404,
      body: { error: 'unsupported_chain', message: `No relayer proxy for chain ${input.chainId}. Supported: ${Object.keys(RELAYER_UPSTREAMS).join(', ')}.` },
    };
  }
  // Pages on other sites must not spend our key through a visitor's browser. Browsers always send
  // Sec-Fetch-Site; non-browser clients don't, and an API key on a public route can't stop those anyway.
  if (input.headers.get('sec-fetch-site') === 'cross-site') {
    return { kind: 'reject', status: 403, body: { error: 'cross_site', message: 'The relayer proxy only serves this app.' } };
  }
  // No key: forward anyway. Zama's testnet relayer serves unauthenticated requests (rate-limited);
  // set ZAMA_RELAYER_API_KEY server-side for the keyed quota (see docs/CHAIN.md).
  const url = upstreamUrl(input.chainId, input.path, input.search);
  if (!url) return { kind: 'reject', status: 400, body: { error: 'bad_path', message: 'That relayer path is not allowed.' } };
  const method = input.method.toUpperCase();
  return { kind: 'forward', url, headers: upstreamHeaders(input.headers, apiKey), hasBody: method !== 'GET' && method !== 'HEAD' };
}
