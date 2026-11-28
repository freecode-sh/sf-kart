import { describe, expect, it } from 'vitest';
import worker from '../site/worker';

// The build as the Worker's asset binding sees it: dist/ at its root.
const files: Record<string, string> = { '/index.html': '<!doctype html>', '/assets/index-abc.js': 'js', '/og-v3.jpg': 'jpg' };
const seen: string[] = [];
const env = {
    ASSETS: {
        async fetch(request: Request) {
            const { pathname } = new URL(request.url);
            seen.push(pathname);
            const body = files[pathname];
            const headers = { 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: '"1"' };
            if (body === undefined) return new Response(null, { status: 404 });
            if (request.headers.get('If-None-Match') === '"1"') return new Response(null, { status: 304, headers });
            return new Response(body, { headers });
        },
    },
};
const get = (path: string) => worker.fetch(new Request(`https://freecode.sh${path}`), env);

describe('site worker', () => {
    it('serves the page at /sf-kart, with and without the slash, and revalidates it', async () => {
        for (const path of ['/sf-kart', '/sf-kart/', '/sf-kart/index.html']) {
            const res = await get(path);
            expect(res.status).toBe(200);
            expect(await res.text()).toBe('<!doctype html>');
            expect(res.headers.get('Cache-Control')).toBe('no-cache');
        }
    });

    it('serves files under the prefix from the root of the build', async () => {
        seen.length = 0;
        const js = await get('/sf-kart/assets/index-abc.js');
        expect(seen).toEqual(['/assets/index-abc.js']);
        expect(await js.text()).toBe('js');
        expect(js.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
        expect((await get('/sf-kart/og-v3.jpg')).headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    });

    it('keeps a revalidated file cached for good', async () => {
        const res = await worker.fetch(new Request('https://freecode.sh/sf-kart/assets/index-abc.js', { headers: { 'If-None-Match': '"1"' } }), env);
        expect(res.status).toBe(304);
        expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    });

    it('never caches a missing file for good', async () => {
        const res = await get('/sf-kart/assets/gone-abc.js');
        expect(res.status).toBe(404);
        expect(res.headers.get('Cache-Control') ?? '').not.toContain('immutable');
    });

    it('sends the root to the game and nothing else outside /sf-kart/', async () => {
        const root = await get('/');
        expect(root.status).toBe(307);
        expect(root.headers.get('Location')).toBe('/sf-kart/');
        seen.length = 0;
        for (const path of ['/index.html', '/assets/index-abc.js', '/sf-karts']) expect((await get(path)).status).toBe(404);
        expect(seen).toEqual([]);
    });

    it('puts the policy headers on every response', async () => {
        for (const path of ['/', '/nope', '/sf-kart', '/sf-kart/assets/index-abc.js', '/sf-kart/missing']) {
            const res = await get(path);
            expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'self' https://freecode.sh");
            expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
            expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
        }
    });
});
