# WebRTC racer

## Development

Run `pnpm install --frozen-lockfile` and `pnpm dev`. Vite serves the game over HTTPS on your local network and uses OpenSSL (included with macOS) to generate a certificate for your current LAN IPv4 addresses.

## Static hosting

Run `pnpm install --frozen-lockfile` and `pnpm build`. Publish the contents of `dist/` to an HTTPS static host. The game supports deployment at the domain root or in a subdirectory. Use `pnpm preview` for a local single-device preview.

## LAN multiplayer

### Test on your Wi-Fi before deploying

On first use, install the public **apex-moto-lan.crt** file printed in the terminal on each test device. On the Mac, import it into the login keychain in Keychain Access, open the certificate, and set its SSL trust to **Always Trust**. For an iPhone or iPad, AirDrop the public certificate, install the downloaded profile in Settings, then enable full trust under **General → About → Certificate Trust Settings**. For Android, use the security settings to install it as a CA certificate. Keep the CA private key on the host.

Open Vite’s **HTTPS Network URL** on the host Mac, then create the race. The invite QR uses the address in the host’s browser. If the Mac’s Wi-Fi address changes, restart `pnpm dev` to issue a matching server certificate under the same trusted CA.

### Pair and race

1. Open the hosted game and choose **LAN-Multiplayer → Spiel erstellen**.
2. A guest on the same LAN scans the invite QR with their phone camera and opens the link, then taps **Spiel beitreten**. If the game is already open, the guest can choose **Spiel beitreten → Einladung scannen**.
3. The guest's game displays a reply QR. On the host, select **Antwort scannen** and scan it. For pairing by copy and paste, open **Ohne Kamera verbinden** on both devices to share the invite link and return the reply.
4. Choose **Fahrer einladen** for each additional guest. Two to four players can race. The host chooses the track and starts the race.

The host's browser runs the simulation. Keep that tab open and active during the race. Riders stay connected for rematches until they leave or the host closes the session.

The game bundles its QR tools and connects players directly over WebRTC. Pairing needs a LAN that allows devices to reach each other. Guest Wi-Fi with client isolation can prevent connections. When browsers use private names ending in `.local`, the LAN must also allow multicast DNS between devices. Use an HTTPS game URL that every device can open. A localhost invite points back to the device that scans it.
