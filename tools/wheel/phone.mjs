/** A touch wheel for the local host. A scan opens the page. Only Join takes the seat. */
import { Session } from '/sdk/client.mjs';
import { NEUTRAL } from '/sdk/controls.mjs';

const byId = (id) => document.getElementById(id);
const wheel = byId('wheel');
const keys = document.querySelector('section');
const action = byId('action');
const leave = byId('leave');
const labels = { continue: 'Continue', race: 'Race!', pause: 'Pause', resume: 'Resume', rematch: 'Race again', local: 'Take wheel' };
let session;
let resume;
let screen;
let steering;
let pedal;
let state = NEUTRAL();

function show(text, label, click) {
    reset();
    byId('message').textContent = text;
    document.querySelector('main').hidden = screen !== 'pause';
    action.hidden = !label;
    action.textContent = label ?? '';
    action.onclick = click;
    leave.hidden = !session?.ready;
}

// A reload can rejoin from the same tab. Never put the ticket in the page or the history.
let invite = location.href;
try {
    if (location.hash) sessionStorage.removeItem('wheel');
    else [invite, resume] = JSON.parse(sessionStorage.getItem('wheel'));
} catch { /* Storage is optional. */ }
history.replaceState(null, '', '/join');
show('Connect to this computer on trusted Wi-Fi.', resume ? 'Rejoin' : 'Join P1', join);

async function join() {
    show('Connecting…');
    try {
        const phone = Session.fromQR(invite, { name: 'P1', peer: false, relayMove: false, reconnect: false, features: [], resume });
        if (phone.endpoint !== 'ws://' + location.host + '/ws') throw Error('Invalid invitation');
        session = phone;
        phone.on('welcome', (frame) => {
            resume = frame.resume;
            try { sessionStorage.setItem('wheel', JSON.stringify([invite, resume])); } catch { /* Optional. */ }
        });
        phone.on('view', ({ view }) => {
            if (session !== phone || !view.playerLabel) return;
            screen = view.hint;
            const help = {
                pause: 'Slide from Gas to keep accelerating. Drag the wheel to steer.',
                wait: 'Loading San Francisco…', local: 'Release the keyboard or gamepad first.',
                resume: 'Paused', rematch: 'Finished', continue: 'Paired · Controls', race: 'Golden Gate',
            };
            show(help[screen], labels[screen], () => phone.event(screen));
        });
        phone.on('disconnected', () => {
            if (session !== phone) return;
            close();
            show('Connection lost. Check the wheel on your computer.', resume ? 'Rejoin' : 'Retry', join);
        });
        await phone.connect();
    } catch (e) {
        close();
        show(e.code === 'room_full' ? 'P1 is already paired.' : 'Check Wi-Fi or scan a new code on your computer.', 'Retry', join);
    }
}

function close() {
    const old = session;
    session = screen = undefined;
    old?.close();
    reset();
}

leave.onclick = () => {
    try { sessionStorage.removeItem('wheel'); } catch { /* Optional. */ }
    session.event('controller-leave');
    close();
    show('Disconnected. Scan a new code to play again.');
};
window.addEventListener('pagehide', close);
window.addEventListener('pageshow', (e) => {
    if (e.persisted) show('Check the wheel on your computer.', resume ? 'Rejoin' : 'Join P1', join);
});
window.addEventListener('blur', reset);
document.addEventListener('visibilitychange', reset);

function reset() {
    steering = pedal = undefined;
    state = NEUTRAL();
    session?.neutralize();
    display();
}

function display() {
    const turn = Math.round(state.axes[0] * 100);
    byId('rim').style.transform = 'rotate(' + turn + 'deg)';
    byId('angle').textContent = turn > 0 ? '+' + turn : turn;
    wheel.setAttribute('aria-valuenow', turn);
    for (const key of keys.children) key.classList.toggle('held', !!state.buttons[key.dataset.key]);
}

wheel.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        steer(state.axes[0] + (e.key === 'ArrowLeft' ? -0.1 : 0.1), 0);
    }
};
wheel.onkeyup = () => steer(0, 0);
keys.onkeydown = (e) => {
    if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) press(e.target.dataset.key);
};
keys.onkeyup = () => press(null);

// Capture one thumb on each side. Slide across keys without lifting the accelerator.
function track(element, move, up) {
    element.onpointerdown = (e) => {
        if (screen !== 'pause') return;
        element.setPointerCapture(e.pointerId);
        move(e, true);
    };
    element.onpointermove = (e) => { if (element.hasPointerCapture(e.pointerId)) move(e, false); };
    element.onlostpointercapture = (e) => up(e.pointerId);
}

function steer(x, y) {
    state.axes[0] = Math.max(-1, Math.min(1, x));
    state.axes[1] = Math.max(-1, Math.min(1, y));
    session?.input(state);
    display();
}

track(wheel, (e, start) => {
    if (start) steering ??= e.pointerId;
    if (e.pointerId !== steering) return;
    const r = wheel.getBoundingClientRect();
    steer(2 * (e.clientX - r.left) / r.width - 1, 2 * (e.clientY - r.top) / r.height - 1);
}, (id) => {
    if (id !== steering) return;
    steering = undefined;
    steer(0, 0);
});

function press(key) {
    state.buttons.fill(0);
    if (key) {
        state.buttons[key] = 1;
        if (key !== '6') state.buttons[7] = 1;
    }
    session?.input(state);
    display();
}

track(keys, (e, start) => {
    if (start) pedal ??= e.pointerId;
    if (e.pointerId !== pedal) return;
    const key = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key]');
    if (key) press(key.dataset.key);
}, (id) => {
    if (id !== pedal) return;
    pedal = undefined;
    press(null);
});
