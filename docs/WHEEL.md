# A phone wheel on your own Wi-Fi

One driver, one phone browser, the usual Golden Gate lap. Use a trusted private network only.
The computer serves the phone over **unencrypted HTTP and WebSocket**. Anyone with a copy of
the invitation could join first. Don't forward ports or use a public network.

## Run it

From the game checkout with Node 24 and the game's usual dependencies installed, put a separate
copy of the SDK next to it. Check the revision and review its licence before installing its locked
production dependencies. Use a fresh checkout for these commands.

```sh
git clone --depth 1 --branch v0.40.5 https://github.com/controller-plus/sdk.git ../sdk
test "$(git -C ../sdk rev-parse HEAD)" = 35e3a4132e9a8eced61333e1b179463ba9e55c09
cat ../sdk/LICENSE.md
npm ci --prefix ../sdk --omit=dev --ignore-scripts --no-audit --no-fund
SFK_API= SFK_DATA_BASE= SFK_BASE=/sf-kart/ npm run build -- --mode wheel --outDir .context/wheel
node tools/wheel/host.mjs ../sdk "${LAN_IP:-127.0.0.1}"
```

Set `LAN_IP` to this computer's private Wi-Fi IPv4 address first. For a test entirely on the
computer, leave it unset and use a second browser on loopback.
The host checks the SDK revision and a clean working tree. Keep the SDK and its licence together.
The normal build and `npm run dev` don't need either.

1. Open `http://127.0.0.1:49510/sf-kart/` on the computer. Choose a ride. In Controls select
   **P1 · Phone wheel**, then **Connect**.
2. On the same Wi-Fi, scan the code on the computer with your camera. Open the link in your
   browser and tap **Join P1**. The code expires after two minutes. This host has no typed code.
   No account or app is needed.
3. On the phone tap **Continue**, then **Race!** when the city is ready. Drag across the wheel
   with your left thumb (centre to straighten, up or down to pitch). Hold **Gas** with your right
   thumb. Slide to **Drift** to hop or hold a slide, then back to Gas to release. Hop at a ramp
   for a trick. **Trick** also does wheelies on the e-bike. **Speed-up** uses one in stock.
   All three keep the gas on. **Brake** cuts gas and reverses at a stop.
4. Use **Pause**, **Resume** or **Race again** on the phone. For settings use Esc on the computer.
   A driving input on your chosen keyboard layout, mouse or physical pad takes over the whole
   pad. Release it, then tap **Take wheel** to hand it back. Inputs never add across devices.

On a drop the wheel lets go. The race continues with the same time and position. Use the usual
controls or tap **Rejoin** in the same tab within five minutes. Lift both thumbs before driving
again. If the tab is gone, use Esc → **P1 · Phone wheel** → **Disconnect**, then connect again.
**Leave** on the phone gives up the seat. If the host stops, restart it and use **Retry**.
Closing the game tab ends the session. Stop the host with Ctrl+C and use the ordinary build to
disable the feature.

## What connects

The game and its assets stay on loopback. Connect opens a same-origin socket to `/wheel` and
starts one phone listener on port 49511 at the chosen address. Only the join QR goes to the
game. The host token stays in Node. The phone fetches the touch page, UI styles, fonts and SDK
modules from that listener. Join opens its `/ws` socket. No hosted relay, peer discovery,
telemetry, CDN or online board is involved.

The SDK's `adapters/node-host.mjs` runs in Node with its locked `ws` and `qrcode` packages. The
phone uses `Session` and `NEUTRAL` from `src/client.mjs` and `src/controls.mjs` and their module
imports. The join link and rotating resume ticket stay in that tab's session storage for reload.
The host accepts one seat, relays axes, buttons and menu actions to the game and sends only the
current control layout back in a private view. The SDK handles liveness and seat reservation.
The game samples the wheel as a gamepad. Run files, times, pickups, bests and ghosts use the
same code as any other drive.
