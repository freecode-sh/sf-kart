/** Optional local build only. The game stays on loopback. Only an open wheel serves the phone. */
import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { isIPv4 } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const address = process.argv[3] ?? '127.0.0.1';
if (!isIPv4(address) || !/^(127\.0\.0\.1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address)) {
    throw Error('Choose a private IPv4 address on this computer.');
}
const sdk = resolve(process.argv[2] ?? '../sdk');
const git = (...args) => execFileSync('git', ['--no-replace-objects', '-C', sdk, ...args], { encoding: 'utf8' }).trim();
if (git('rev-parse', 'HEAD') !== '35e3a4132e9a8eced61333e1b179463ba9e55c09' || git('status', '--porcelain', '-uall')) {
    throw Error('Expected a clean SDK v0.40.5 checkout.');
}
const { ControllerHost } = await import(pathToFileURL(join(sdk, 'adapters/node-host.mjs')));
const { WebSocketServer } = createRequire(join(sdk, 'package.json'))('ws');

const desktop = '127.0.0.1:49510';
const phone = address + ':49511';
const types = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.md': 'text/plain', '.txt': 'text/plain',
};

// Only files in these two lists. No source checkout, game data or invitations on the phone port.
function serve(host, files) {
    return createServer(async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Content-Security-Policy', `default-src 'self'; connect-src 'self' ws://${host}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
        const path = files.get(req.url);
        if (req.method === 'GET' && req.headers.host === host && path) {
            try {
                const body = await readFile(path);
                res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' });
                res.end(body);
                return;
            } catch { /* missing file */ }
        }
        res.writeHead(404).end();
    });
}

const dist = '.context/wheel';
const gameFiles = new Map([['/sf-kart/', join(dist, 'index.html')]]);
for (const file of await readdir(dist, { recursive: true })) gameFiles.set('/sf-kart/' + file, join(dist, file));
const controls = new Map([
    ['/join', 'tools/wheel/phone.html'], ['/phone.mjs', 'tools/wheel/phone.mjs'], ['/phone.css', 'tools/wheel/phone.css'],
    ['/tokens.css', 'src/app/ui/tokens.css'], ['/license', join(sdk, 'LICENSE.md')],
]);
for (const file of await readdir('src/app/ui/fonts')) {
    if (file.endsWith('.woff2') || file.endsWith('-OFL.txt')) controls.set('/fonts/' + file, 'src/app/ui/fonts/' + file);
}
for (const file of await readdir(join(sdk, 'src'))) {
    if (file.endsWith('.mjs')) controls.set('/sdk/' + file, join(sdk, 'src', file));
}

const server = serve(desktop, gameFiles);
const bridge = new WebSocketServer({ noServer: true, maxPayload: 64 });
server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/wheel' || req.headers.host !== desktop || req.headers.origin !== 'http://' + desktop || bridge.clients.size) {
        socket.destroy();
        return;
    }
    bridge.handleUpgrade(req, socket, head, pair);
});
server.listen(49510, '127.0.0.1', () => console.log('Open http://' + desktop + '/sf-kart/ on this computer.'));

function pair(game) {
    const listener = serve(phone, controls);
    const host = new ControllerHost({
        server: listener, origin: 'http://' + phone, maxPlayers: 1,
        game: { id: 'local', name: 'SF Kart', controls: {} },
    });
    const send = (message) => {
        if (game.readyState !== 1) return;
        if (game.bufferedAmount > 65536) game.terminate();
        else game.send(JSON.stringify(message));
    };
    const expire = setTimeout(() => game.close(), 120000);
    const end = setTimeout(() => game.close(), host.expires - Date.now());
    let seat;
    host.on('join', ({ playerId }) => {
        clearTimeout(expire);
        seat = playerId;
        send({ type: 'join' });
    });
    host.on('input', ({ playerId, input, recovered }) => {
        if (playerId === seat) send({ type: 'input', axes: input.axes, buttons: input.buttons, recovered });
    });
    host.on('event', ({ playerId, event }) => {
        if (playerId !== seat) return;
        if (event === 'controller-leave') host.remove(playerId);
        else send({ type: 'action', event });
    });
    host.on('leave', () => {
        seat = null;
        send({ type: 'drop' });
    });
    host.on('removed', ({ reason }) => game.close(1000, reason));
    game.on('message', (data) => {
        if (seat) host.setView(seat, {
            kind: 'gamepad', modes: ['wheel'], title: 'SF Kart', playerLabel: 'P1 Phone', playerColor: '#fe6a00', hint: data.toString(),
        });
    });
    game.on('close', () => {
        clearTimeout(expire);
        clearTimeout(end);
        listener.close();
        listener.closeAllConnections();
        void host.close();
    });
    game.on('error', () => game.terminate());
    listener.on('error', () => game.close());
    listener.listen(49511, address, async () => {
        try {
            send({ type: 'invite', png: (await host.qrPNG()).toString('base64') });
        } catch {
            game.close();
        }
    });
}
