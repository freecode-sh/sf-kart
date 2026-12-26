/** The optional computer host speaks only to this tab. A phone is never a second racer. */
import type { InputManager, RawPadState } from './input';
import { button, el, setChildren } from './ui/dom';
import { wordmark } from './ui/identity';
import { driving, WheelPad } from './wheelPad';

type Action = 'continue' | 'wait' | 'race' | 'pause' | 'resume' | 'rematch' | 'local';
type Status = 'off' | 'connecting' | 'scan' | 'paired' | 'lost' | 'failed';

class Wheel {
    private socket?: WebSocket;
    private status: Status = 'off';
    private action?: Action;
    private qr = '';
    private readonly pad = new WheelPad();
    private readonly dialog = el('dialog', {
        class: 'card', 'aria-label': 'Phone wheel',
        style: { border: 'none', font: 'inherit', background: 'var(--fog-solid)' },
        on: { keydown: (e) => e.stopPropagation(), cancel: () => this.dismiss() },
    });
    private local = false;
    onAction?: (action: Action) => void;
    notify?: (message: string) => void;

    constructor() {
        window.addEventListener('pagehide', () => {
            this.stop();
            this.dismiss();
        });
    }

    entry(): HTMLButtonElement {
        return button({
            class: 'row sel wheel', style: { marginTop: '12px', background: 'var(--fill)', borderRadius: 'var(--radius-row)' },
            on: {
                keydown: (e) => { if (e.code === 'Enter' || e.code === 'Space') e.stopPropagation(); },
                click: () => {
                    document.body.append(this.dialog);
                    this.render();
                    this.dialog.showModal();
                },
            },
        }, el('span', { class: 'name' }, 'P1 · Phone wheel'), el('span', { class: 'label', style: { marginLeft: 'auto' } }, this.label()));
    }

    private label(): string {
        return { off: 'Connect', connecting: 'Opening…', scan: 'Scan', paired: this.local ? 'Local' : 'Paired', lost: 'Rejoin', failed: 'Retry' }[this.status];
    }

    private dismiss(): void {
        this.dialog.close();
        this.dialog.remove();
        this.dialog.replaceChildren();
        if (this.status === 'connecting' || this.status === 'scan') this.stop();
    }

    private render(): void {
        for (const label of document.querySelectorAll('.wheel .label')) label.textContent = this.label();
        if (!this.dialog.isConnected) return;
        const status = this.status;
        const paired = status === 'paired' || status === 'lost';
        const messages = {
            off: 'This computer will serve one phone over unencrypted Wi-Fi. Use a trusted network. No external service.',
            connecting: 'Opening the wheel on this computer…',
            scan: 'On the same Wi-Fi, scan with your phone camera. Open in your browser and tap Join P1.',
            paired: this.local ? 'Keyboard or gamepad in use. Release it, then tap Take wheel.' : 'Paired. Steer on the left. Slide from Gas to Drift, Trick or Speed-up to keep accelerating.',
            lost: 'Phone disconnected. Use your keyboard or gamepad, or tap Rejoin on the same phone within five minutes.',
            failed: 'Wheel unavailable or invitation expired. Check the local host and try again.',
        };
        const action = (text: string, click: () => void) => button({ class: 'go', autofocus: true, on: { click } }, text);
        const primary = paired ? action('Done', () => this.dismiss()) :
            status === 'off' || status === 'failed' ? action(status === 'off' ? 'Connect' : 'Retry', () => this.connect()) : null;
        setChildren(this.dialog,
            wordmark('small'),
            el('div', { class: 'label' }, 'P1 · Local Wi-Fi'),
            el('h2', null, 'Phone wheel'),
            el('div', { role: 'status' }, messages[status]),
            this.qr && el('img', {
                src: this.qr, alt: 'Scan to join as P1',
                style: { margin: '16px auto 0', width: 'min(80%, 36vh)', flexShrink: '0', padding: '10px', background: 'var(--on-action)' },
            }),
            el('div', { class: 'card-foot' },
                button({ class: 'back', on: { click: () => { this.stop(); this.dismiss(); } } }, paired ? 'Disconnect' : 'Cancel'),
                primary,
            ),
        );
        if (this.dialog.open) (primary ?? this.dialog.querySelector('button'))?.focus();
    }

    private stop(status: Status = 'off'): void {
        this.socket?.close();
        this.socket = undefined;
        this.setStatus(status);
    }

    private setStatus(status: Status): void {
        this.status = status;
        this.pad.release();
        this.action = undefined;
        this.local = false;
        if (status !== 'scan') this.qr = '';
        this.render();
    }

    private connect(): void {
        this.setStatus('connecting');
        const socket = new WebSocket('ws://' + location.host + '/wheel');
        this.socket = socket;
        const timeout = window.setTimeout(() => {
            if (socket === this.socket && this.status === 'connecting') this.stop('failed');
        }, 8000);
        socket.onclose = (e) => {
            clearTimeout(timeout);
            if (socket !== this.socket) return;
            this.stop(e.reason === 'removed' ? 'off' : 'failed');
            this.notify?.('Phone off · Keyboard or gamepad ready');
        };
        socket.onmessage = (e) => {
            clearTimeout(timeout);
            if (socket !== this.socket) return;
            const m = JSON.parse(e.data);
            if (m.type === 'invite') {
                this.qr = 'data:image/png;base64,' + m.png;
                this.setStatus('scan');
            } else if (m.type === 'join') {
                this.setStatus('paired');
                this.notify?.('P1 · Phone wheel paired');
            } else if (m.type === 'drop') {
                this.setStatus('lost');
                this.notify?.('Phone lost · Keyboard or gamepad ready · Esc to reconnect');
            } else if (this.status === 'paired' && m.type === 'input' && this.action === 'pause') {
                this.pad.input(m.axes, m.buttons, m.recovered);
            } else if (this.status === 'paired' && m.type === 'action' && this.action && m.event === this.action) {
                if (this.dialog.open) this.dismiss();
                if (this.local) {
                    this.local = false;
                    this.render();
                } else this.onAction?.(this.action);
                this.action = undefined;
                this.pad.release();
            }
        };
    }

    /** The phone's one menu action. Changing screens also drops any queued taps. */
    show(action: Action): void {
        if (this.status !== 'paired' || this.socket?.readyState !== WebSocket.OPEN) return;
        const screen = this.local ? 'local' : action;
        if (screen === this.action) return;
        this.pad.release();
        this.action = screen;
        this.socket.send(screen);
    }

    get paired(): boolean {
        return this.status === 'paired';
    }

    /** During a race the phone shows Pause. Any driving input here takes the whole pad back. */
    get active(): boolean {
        return this.action === 'pause';
    }

    sample(input: InputManager): RawPadState {
        const native = input.sample();
        if (!this.active || !input.enabled) return native;
        if (driving(native)) {
            this.local = true;
            this.show('local');
            this.render();
            this.notify?.('Keyboard or gamepad · Tap Take wheel to switch back');
            return native;
        }
        const pad = this.pad.sample();
        if (driving(pad)) input.usedGamepad = true;
        return pad;
    }
}

export const wheel = import.meta.env.MODE === 'wheel' && location.origin === 'http://127.0.0.1:49510' ? new Wheel() : null;
