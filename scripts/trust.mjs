#!/usr/bin/env node
/**
 * List or revoke trusted phones remembered by dsh-mobile-remote.
 *
 *   node scripts/trust.mjs                 # list trusted devices
 *   node scripts/trust.mjs --revoke <id>   # revoke one device
 *   node scripts/trust.mjs --revoke-all    # revoke every device
 *   node scripts/trust.mjs --json
 *
 * Talks to the loopback-only trust endpoint (127.0.0.1); never touches the
 * tailnet route.
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('usage: node scripts/trust.mjs [--revoke <id> | --revoke-all] [--json]')
  process.exit(0)
}
const json = args.includes('--json')
const revokeAll = args.includes('--revoke-all')
const revokeIndex = args.indexOf('--revoke')
const revokeId = revokeIndex >= 0 ? args[revokeIndex + 1] : undefined
if (revokeIndex >= 0 && (revokeId === undefined || revokeId.startsWith('--'))) {
  console.error('--revoke needs a device id (see the list output)')
  process.exit(1)
}

const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
let port
try {
  port = JSON.parse(readFileSync(join(dshHome, 'mobile-remote.json'), 'utf8')).port
} catch {
  console.error('cannot read ~/.dsh/mobile-remote.json; start DSH Desktop first.')
  process.exit(1)
}
if (typeof port !== 'number') {
  console.error('pairing file has no port; restart DSH Desktop once.')
  process.exit(1)
}

const endpoint = `http://127.0.0.1:${String(port)}/__dshm-local/trust`
const headers = { accept: 'application/json', 'x-dshm-local': '1' }

async function call(method, url) {
  const response = await fetch(url, { method, headers, signal: AbortSignal.timeout(4000) })
  const text = await response.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = undefined
  }
  if (!response.ok) throw new Error(`HTTP ${String(response.status)} ${text.slice(0, 200)}`)
  return data
}

if (revokeAll || revokeId !== undefined) {
  const query = revokeAll ? '?revoke=all' : `?revoke=${encodeURIComponent(revokeId)}`
  const result = await call('POST', `${endpoint}${query}`)
  if (json) console.log(JSON.stringify(result, undefined, 2))
  else console.log(`revoked ${String(result.removed)} device(s)`)
  process.exit(0)
}

const data = await call('GET', endpoint)
if (json) {
  console.log(JSON.stringify(data, undefined, 2))
  process.exit(0)
}
console.log(`trust window : ${String(data.trustDays)} days`)
console.log(`auto-login   : ${data.autoUrl ?? '/__dshm/auto'}`)
if (!Array.isArray(data.devices) || data.devices.length === 0) {
  console.log('devices      : (none — pair once to remember a phone)')
  process.exit(0)
}
console.log('devices      :')
for (const device of data.devices) {
  const expires = new Date(device.expiresAt).toLocaleString()
  const lastUsed = device.lastUsedAt === undefined ? 'never' : new Date(device.lastUsedAt).toLocaleString()
  console.log(`  ${device.id}  ${device.label}`)
  console.log(`    expires: ${expires}   last used: ${lastUsed}`)
}
