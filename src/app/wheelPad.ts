/** One optional pad at the same boundary as a physical stick. All timing stays in the race. */
import { BUTTON_ACCELERATE, BUTTON_BRAKE, BUTTON_DRIFT, BUTTON_ITEM, quantizeAxis, TrickDir, type RawPadState } from './input';

const idle = (): RawPadState => ({ buttons: 0, stickXRaw: 7, stickYRaw: 7, trick: TrickDir.None });
export const driving = (p: RawPadState) => !!(p.buttons || p.trick || p.stickXRaw !== 7 || p.stickYRaw !== 7);

export class WheelPad {
    private held = idle();
    private pressed = 0;
    private trick = TrickDir.None;
    private blocked = false;

    release(): void {
        this.held = idle();
        this.pressed = 0;
        this.trick = TrickDir.None;
        this.blocked = false;
    }

    /** Standard axes, pedals, shoulders and up. Never revive a stale hold on a refresh. */
    input(axes: number[], buttons: number[], recovered = false): void {
        if (recovered || !Array.isArray(axes) || !Array.isArray(buttons) || axes.length !== 4 || buttons.length !== 16 ||
            !axes.every((v) => Number.isFinite(v) && Math.abs(v) <= 1) ||
            !buttons.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) {
            this.release();
            this.blocked = true;
            return;
        }
        const down = (i: number) => buttons[i]! >= 0.5;
        const pad = idle();
        pad.stickXRaw = quantizeAxis(axes[0]!);
        pad.stickYRaw = quantizeAxis(-axes[1]!);
        if (down(6)) pad.buttons = BUTTON_BRAKE;
        else if (down(7)) pad.buttons = BUTTON_ACCELERATE;
        if (down(5)) pad.buttons |= BUTTON_DRIFT;
        if (down(4)) pad.buttons |= BUTTON_ITEM;
        if (down(12)) pad.trick = TrickDir.Up;
        if (this.blocked) {
            this.blocked = driving(pad);
            return;
        }
        // Keep taps shorter than one physics frame. Never combine opposite pedals.
        if (pad.buttons & BUTTON_BRAKE) this.pressed = 0;
        else if ((pad.buttons & ~this.held.buttons) & (BUTTON_DRIFT | BUTTON_ITEM)) this.pressed |= pad.buttons;
        if (pad.trick && !this.held.trick) this.trick = pad.trick;
        this.held = pad;
    }

    sample(): RawPadState {
        const pad = { ...this.held, buttons: this.held.buttons | this.pressed, trick: this.trick };
        this.pressed = 0;
        this.trick = TrickDir.None;
        return pad;
    }
}
