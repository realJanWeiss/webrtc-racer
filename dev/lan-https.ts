import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'

function openssl(cwd: string, args: string[]) {
  execFileSync('openssl', args, { cwd, stdio: 'pipe' })
}

export function lanHttps() {
  const addresses = Object.values(networkInterfaces()).flatMap(entries =>
    (entries ?? []).filter(entry => entry.family === 'IPv4' && !entry.internal).map(entry => entry.address),
  )
  if (!addresses.length) throw new Error('Connect the host to your LAN before starting LAN testing.')

  // Keep the signing key outside Vite's project root, and retain the same CA across Wi-Fi changes.
  const data = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'webrtc-racer')
  const ca = join(data, 'lan-ca')
  const certificate = 'webrtc-racer-lan.crt'
  if (!existsSync(ca)) {
    mkdirSync(data, { recursive: true, mode: 0o700 })
    const staging = mkdtempSync(join(data, 'new-ca-'))
    try {
      openssl(staging, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-days', '1825',
        '-subj', '/CN=WebRTC racer Local Testing CA', '-addext', 'basicConstraints=critical,CA:TRUE,pathlen:0',
        '-addext', 'keyUsage=critical,keyCertSign,cRLSign', '-keyout', 'ca.key', '-out', certificate])
      // Publish the certificate and key together, including on concurrent first launches.
      if (!existsSync(ca)) {
        try { renameSync(staging, ca) } catch (error) { if (!existsSync(ca)) throw error }
      }
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
  }

  const work = mkdtempSync(join(tmpdir(), 'webrtc-racer-tls-'))
  try {
    const names = ['DNS:localhost', 'IP:127.0.0.1', ...addresses.map(ip => 'IP:' + ip)]
    writeFileSync(join(work, 'extensions.cnf'), [
      'basicConstraints=critical,CA:FALSE', 'keyUsage=critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth', 'subjectAltName=' + names.join(','),
    ].join('\n'))
    openssl(work, ['req', '-new', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=WebRTC racer LAN',
      '-keyout', 'server.key', '-out', 'server.csr'])
    openssl(work, ['x509', '-req', '-in', 'server.csr', '-CA', join(ca, certificate),
      '-CAkey', join(ca, 'ca.key'), '-set_serial', '0x' + randomBytes(16).toString('hex'),
      '-days', '30', '-sha256', '-extfile', 'extensions.cnf', '-out', 'server.crt'])
    console.info('LAN testing certificate to trust on each device:', join(ca, certificate))
    console.info('Open the HTTPS Network URL on the host before creating an invite.')
    return { cert: readFileSync(join(work, 'server.crt')), key: readFileSync(join(work, 'server.key')) }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
