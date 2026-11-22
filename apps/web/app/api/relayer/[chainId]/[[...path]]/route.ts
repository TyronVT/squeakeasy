// Sepolia relayer proxy (M8): /api/relayer/<chainId>/<path> → Zama's hosted relayer, adding the API
// key from the server-only env ZAMA_RELAYER_API_KEY so it never reaches the browser. The mapping
// (allowed chains, paths and headers) lives in ../../relayerProxy.ts.
import { API_KEY_ENV, downstreamHeaders, planRelayerRequest } from '../../relayerProxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ chainId: string; path?: string[] }> };

async function proxy(req: Request, ctx: Ctx): Promise<Response> {
  const { chainId, path } = await ctx.params;
  const plan = planRelayerRequest(
    { chainId, path, search: new URL(req.url).search, method: req.method, headers: req.headers },
    process.env[API_KEY_ENV]?.trim() || undefined,
  );
  if (plan.kind === 'reject') return Response.json(plan.body, { status: plan.status, headers: { 'cache-control': 'no-store' } });

  let upstream: Response;
  try {
    upstream = await fetch(plan.url, {
      method: req.method,
      headers: plan.headers,
      // Stream the body through instead of buffering it (input proofs carry ciphertexts).
      body: plan.hasBody ? req.body : undefined,
      // Node's fetch needs this to send a streamed body.
      ...(plan.hasBody ? { duplex: 'half' } : {}),
      redirect: 'manual',
      cache: 'no-store',
      signal: req.signal,
    } as RequestInit);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: 'relayer_unreachable', message: `Could not reach the Zama relayer: ${message}` }, { status: 502 });
  }
  return new Response(req.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: downstreamHeaders(upstream.headers),
  });
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
