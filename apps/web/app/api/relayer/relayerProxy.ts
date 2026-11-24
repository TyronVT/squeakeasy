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
//
// Key mirror: `v2/keyurl` answers with links to the FHE public key and CRS in Zama's S3 bucket
// (eu-west-1). From some networks that bucket crawls (the 4.6 MB CRS at about 6 KB/s, so the first
// encryption waits minutes). We rewrite those links to /api/relayer/<chainId>/keys/<bucket>/<path>,
// fetch the file server-side and send it back with long cache headers, so the CDN serves it from an
// edge near the player. The bytes pass through unchanged (the SDK checks them against the chain).

/** Chains we proxy, and Zama's relayer for each (keep in step with `@zama-fhe/sdk/chains`). */
export const RELAYER_UPSTREAMS: Readonly<Record<string, string>> = {
  '11155111': 'https://relayer.testnet.zama.org',
};

/** First path segment of the key mirror: /api/relayer/<chainId>/keys/<bucket host>/<object path>. */
export const KEYS_SEGMENT = 'keys';

/** Zama's public key buckets we mirror, per chain. Nothing else is ever fetched through the mirror. */
export const KEY_HOSTS: Readonly<Record<string, RegExp>> = {
  '11155111': /^zama-mpc-testnet-public-[a-z0-9]+\.s3\.eu-west-1\.amazonaws\.com$/,
};

/** Key files are named by their key id and never change: a day in the browser, a year on the CDN. */
export const KEY_CACHE_CONTROL = 'public, max-age=86400, s-maxage=31536000';

const KEY_PATH_SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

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
  | { kind: 'forward'; url: string; headers: Headers; hasBody: boolean }
  | { kind: 'key'; url: string };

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

/** A mirrored key path (`keys/<bucket host>/<object path>`) → the bucket URL, or null when it is not one of Zama's key files. */
export function keyUpstreamUrl(chainId: string, path: readonly string[] | undefined): string | null {
  const hosts = KEY_HOSTS[chainId];
  const [first, host, ...rest] = path ?? [];
  if (!hosts || first !== KEYS_SEGMENT || !host || !hosts.test(host) || rest.length === 0) return null;
  if (rest.some((s) => !KEY_PATH_SEGMENT.test(s))) return null;
  return `https://${host}/${rest.join('/')}`;
}

/** A bucket URL → its link on our mirror; anything that is not one of Zama's key files comes back unchanged. */
export function mirrorKeyUrl(url: string, origin: string, chainId: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (u.protocol !== 'https:' || u.port || u.search || u.hash || u.username || u.password) return url;
  const segs = u.pathname.split('/').filter(Boolean);
  const path = [KEYS_SEGMENT, u.hostname, ...segs];
  // Only rewrite what the mirror will serve, and only when it maps back to the very same URL.
  if (keyUpstreamUrl(chainId, path) !== url) return url;
  return `${origin}/api/relayer/${chainId}/${path.join('/')}`;
}

/** Is this the relayer's key-links endpoint (`v2/keyurl`)? */
export function isKeyUrlPath(path: readonly string[] | undefined): boolean {
  return !!path && path.length > 0 && path[path.length - 1] === 'keyurl';
}

/** The `keyurl` answer with every `urls` entry pointed at our mirror. Other fields are copied as they are. */
export function rewriteKeyUrls(body: unknown, origin: string, chainId: string): unknown {
  if (Array.isArray(body)) return body.map((v) => rewriteKeyUrls(v, origin, chainId));
  if (body === null || typeof body !== 'object') return body;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    out[k] =
      k === 'urls' && Array.isArray(v)
        ? v.map((x) => (typeof x === 'string' ? mirrorKeyUrl(x, origin, chainId) : x))
        : rewriteKeyUrls(v, origin, chainId);
  }
  return out;
}

/** Headers for a mirrored key file: its type and length, cacheable. */
export function keyHeaders(upstream: Headers): Headers {
  const out = new Headers({ 'cache-control': KEY_CACHE_CONTROL, 'content-type': upstream.get('content-type') ?? 'application/octet-stream' });
  // The length only holds when fetch did not decode the body.
  const length = upstream.get('content-length');
  if (length && !upstream.get('content-encoding')) out.set('content-length', length);
  return out;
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
  const method = input.method.toUpperCase();
  if (input.path?.[0] === KEYS_SEGMENT) {
    if (method !== 'GET' && method !== 'HEAD') {
      return { kind: 'reject', status: 405, body: { error: 'method_not_allowed', message: 'Key files are read-only.' } };
    }
    const key = keyUpstreamUrl(input.chainId, input.path);
    if (!key) return { kind: 'reject', status: 400, body: { error: 'bad_path', message: 'That key file is not allowed.' } };
    return { kind: 'key', url: key };
  }
  // No key: forward anyway. Zama's testnet relayer serves unauthenticated requests (rate-limited);
  // set ZAMA_RELAYER_API_KEY server-side for the keyed quota (see docs/CHAIN.md).
  const url = upstreamUrl(input.chainId, input.path, input.search);
  if (!url) return { kind: 'reject', status: 400, body: { error: 'bad_path', message: 'That relayer path is not allowed.' } };
  return { kind: 'forward', url, headers: upstreamHeaders(input.headers, apiKey), hasBody: method !== 'GET' && method !== 'HEAD' };
}
