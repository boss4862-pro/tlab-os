/**
 * Cloudflare Pages Middleware — Markdown Content Negotiation for AI Agents.
 * When a client explicitly requests Accept: text/markdown (without text/html)
 * on the homepage, return /llms-full.txt as text/markdown; charset=utf-8.
 * Standard browsers requesting text/html receive the normal TLaB OS web app.
 */
export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const accept = (request.headers.get('accept') || '').toLowerCase();

  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    (url.pathname === '/' || url.pathname === '/index.html') &&
    accept.includes('text/markdown') &&
    !accept.includes('text/html')
  ) {
    try {
      const mdRes = await env.ASSETS.fetch(new Request(new URL('/llms-full.txt', url.origin)));
      if (mdRes.ok) {
        const body = request.method === 'HEAD' ? null : await mdRes.text();
        return new Response(body, {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Cache-Control': 'public, max-age=1800',
            'Vary': 'Accept',
            'X-Content-Type-Options': 'nosniff',
            'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
          },
        });
      }
    } catch {
      // Fall through to standard HTML response on asset fetch failure.
    }
  }

  return next();
}
