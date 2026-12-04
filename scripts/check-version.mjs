#!/usr/bin/env node
/**
 * “เว็บนี้รันเวอร์ชันไหนอยู่?” — asks each deployment directly, no SSH needed.
 *
 *   npm run version                          # local dev server (http://127.0.0.1:3000)
 *   npm run version -- --url https://uat.aph-ita.co.th
 *   npm run version -- --all                 # every environment in deploy/environments.json
 *   npm run version -- --all --expect origin/main   # fail when a host is not on that commit
 *
 * Exit codes: 0 = reachable and matches · 1 = behind/mismatch · 2 = app not deployed / unreachable
 */
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const argv = process.argv.slice(2)
function arg(name, fallback = '') {
  const eq = argv.find((a) => a.startsWith(`--${name}=`))
  if (eq) return eq.split('=').slice(1).join('=')
  const idx = argv.indexOf(`--${name}`)
  if (idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith('--')) return argv[idx + 1]
  return fallback
}

const ALL = argv.includes('--all')
const URL_ARG = arg('url', '')
const EXPECT = arg('expect', '')
const TIMEOUT = Number(arg('timeout', '15')) * 1000

const map = JSON.parse(await readFile(new URL('../deploy/environments.json', import.meta.url), 'utf8'))

const targets = ALL
  ? map.environments.map((e) => ({ name: e.name, url: `https://${e.host}` }))
  : [{ name: 'target', url: URL_ARG || 'http://127.0.0.1:3000' }]

let localSha = null
try {
  localSha = (await promisify(execFile)('git', ['-C', new URL('..', import.meta.url).pathname, 'rev-parse', '--short=12', EXPECT || 'origin/main'])).stdout.trim()
} catch { /* git optional */ }

const bold = (s) => `\x1b[1m${s}\x1b[0m`
const dim = (s) => `\x1b[2m${s}\x1b[0m`

console.log(`\n${bold('── deployed versions ──────────────────────────────────────────')}`)
if (localSha) console.log(`  ${dim('local')} ${EXPECT || 'origin/main'} = ${localSha}\n`)

let worst = 0
for (const t of targets) {
  let verdict = 'ok'
  let line = ''
  try {
    const res = await fetch(`${t.url}/api/version`, {
      headers: { 'user-agent': 'APH-VersionCheck/1.0', accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT)
    })
    const text = await res.text()
    let body = null
    try { body = JSON.parse(text) } catch { /* not our app */ }

    if (!body || body.app !== 'aph-website') {
      // A hosting control panel answers instead of the app — that is exactly the "not deployed" case.
      const looksPlesk = /plesk|domain default page/i.test(text)
      verdict = 'not-deployed'
      line = `HTTP ${res.status} · ${looksPlesk ? 'Plesk default page — ยังไม่มีแอปอยู่บนโดเมนนี้' : 'ไม่ใช่แอปของเรา (ตอบกลับไม่ใช่ JSON)'}`
    } else {
      const commit = String(body.commit || '').slice(0, 12)
      line = `${body.env || '?'} · ${commit || 'no commit'} · ${body.release || 'no release'} · ${body.dataSource || '?'} · uptime ${Math.round((body.runtime?.uptimeSeconds || 0) / 60)}m`
      if (EXPECT && localSha && commit && commit !== localSha) {
        verdict = 'stale'
        line += `  ${dim(`≠ ${localSha}`)}`
      }
      if (body.indexable) line += `  ${dim('(indexable)')}`
    }
  } catch (err) {
    verdict = 'unreachable'
    line = `เข้าไม่ถึง: ${err.message}`
  }

  const icon = verdict === 'ok' ? '\x1b[32m✔\x1b[0m' : verdict === 'stale' ? '\x1b[33m⚠\x1b[0m' : '\x1b[31m✖\x1b[0m'
  console.log(`  ${icon} ${t.name.padEnd(9)} ${t.url.padEnd(34)} ${dim(line)}`)
  worst = Math.max(worst, verdict === 'ok' ? 0 : verdict === 'stale' ? 1 : 2)
}
console.log('')
process.exit(worst)
