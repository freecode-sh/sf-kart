import { describe, expect, it } from 'vitest';
import { quantizeAxis, TrickDir } from '../src/app/input';
import { decodeRun, encodeRun, InputDevice } from '../src/app/rules/runfile';
import { driving, WheelPad } from '../src/app/wheelPad';

const keys = (...held: number[]) => Array.from({ length: 16 }, (_, i) => held.includes(i) ? 1 : 0);
const center = [0, 0, 0, 0];
const idle = { buttons: 0, stickXRaw: 7, stickYRaw: 7, trick: TrickDir.None };

describe('phone wheel', () => {
    it('uses the full physical stick curve on both axes and survives a run file round trip', async () => {
        const wheel = new WheelPad();
        const pads = [];
        for (let i = -127; i <= 127; ++i) {
            const x = i / 127;
            wheel.input([x, x, 0, 0], keys(7, 5));
            const pad = wheel.sample();
            expect(pad).toEqual({ buttons: 9, stickXRaw: quantizeAxis(x), stickYRaw: quantizeAxis(-x), trick: 0 });
            pads.push(pad);
        }
        expect(new Set(pads.map((p) => p.stickXRaw)).size).toBe(15);
        const file = await encodeRun({ rulesHash: '0'.repeat(64), vehicle: 'robotaxi', device: InputDevice.Gamepad, flags: 0, finishFrame: 0, splits: [], pads });
        expect((await decodeRun(file)).pads).toEqual(pads);
    });

    it('keeps short taps, sends tricks once and never combines gas and brake', () => {
        const wheel = new WheelPad();
        wheel.input(center, keys(7, 4, 12));
        wheel.input(center, keys(7));
        expect(wheel.sample()).toEqual({ ...idle, buttons: 5, trick: TrickDir.Up });
        expect(wheel.sample()).toEqual({ ...idle, buttons: 1 });
        wheel.input(center, keys(7, 12));
        expect(wheel.sample().trick).toBe(TrickDir.Up);
        expect(wheel.sample().trick).toBe(TrickDir.None);
        wheel.input(center, keys(7, 6));
        expect(wheel.sample()).toEqual({ ...idle, buttons: 2 });
    });

    it('drops queued edges and steering on release and ignores recovered holds until neutral', () => {
        const wheel = new WheelPad();
        const held = keys(7, 5, 12);
        wheel.input([1, 0, 0, 0], held);
        wheel.release();
        expect(wheel.sample()).toEqual(idle);
        wheel.input(center, held, true);
        wheel.input(center, held);
        expect(wheel.sample()).toEqual(idle);
        wheel.input(center, keys());
        wheel.input(center, held);
        expect(driving(wheel.sample())).toBe(true);
        wheel.input([NaN, 0, 0, 0], held);
        expect(wheel.sample()).toEqual(idle);
    });
});
