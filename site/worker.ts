/**
 * freecode's deployment of the game: a Cloudflare Worker (site/wrangler.jsonc) that serves the build in
 * dist/ at /sf-kart/, the path freecode.sh forwards to it. The build's URLs all start with /sf-kart/
 * (vite.config.ts), so the Worker drops that prefix to find the file. Every response carries a strict
 * content security policy; hashed files are cached for good and the page is revalidated every time.
 */

const BASE = '/sf-kart';

const CSP = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval' https://platform.x.com https://platform.twitter.com",
    'frame-src https://platform.twitter.com https://platform.x.com',
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://cdn.freecode.sh",
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "connect-src 'self' https://cdn.freecode.sh https://sfkart-api.freecode.sh https://auth.freecode.sh",
    "frame-ancestors 'self' https://freecode.sh",
    "base-uri 'self'",
    "form-action 'none'",
].join('; ');

const IMMUTABLE = 'public, max-age=31536000, immutable';

export interface Env {
    ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url);
        if (url.pathname === '/') return secure(new Response(null, { status: 307, headers: { Location: `${BASE}/` } }));
        if (url.pathname !== BASE && !url.pathname.startsWith(`${BASE}/`)) return secure(new Response('Not found', { status: 404 }));

        const path = url.pathname.slice(BASE.length);
        const page = path === '' || path === '/' || path === '/index.html';
        url.pathname = page ? '/index.html' : path;
        const asset = await env.ASSETS.fetch(new Request(url, request));
        const response = new Response(asset.body, asset);
        if (page) response.headers.set('Cache-Control', 'no-cache');
        // (A 304 too: its headers replace the cached copy's.)
        else if ((asset.ok || asset.status === 304) && /^\/(?:assets|data)\//.test(path)) response.headers.set('Cache-Control', IMMUTABLE);
        return secure(response);
    },
};

function secure(response: Response): Response {
    response.headers.set('Content-Security-Policy', CSP);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    return response;
}
