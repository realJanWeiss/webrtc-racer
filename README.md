# WebRTC racer

Arcade racing game with WebRTC-powered multiplayer for LAN-parties.

## Development

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Local testing requires HTTPS. Accept the self-signed certificate on each test device.

## Tests

With Node.js 22.18 or newer, install Chromium once and run both suites.

```sh
pnpm exec playwright install --only-shell chromium
pnpm test
```

Use `pnpm test:unit` for the simulation and LAN host checks, or `pnpm test:e2e` for the browser checks against the production build.

## Static hosting

After installing dependencies, run `pnpm build` and publish the contents of `dist/` to an HTTPS static host.

## LAN multiplayer

Connect all devices to the same local network and use an HTTPS game URL they can all open. Guest Wi-Fi may block direct connections.

1. On the host, choose **LAN-Multiplayer → Spiel erstellen**.
2. The guest scans the invite QR code, opens the link, and chooses **Spiel beitreten**.
3. On the host, choose **Antwort scannen** and scan the guest’s reply QR code. To pair by copy and paste, use **Ohne Kamera verbinden** on both devices.
4. Use **Fahrer einladen** for each additional guest. Choose a track and start the race. Keep the host tab open and active while playing.
