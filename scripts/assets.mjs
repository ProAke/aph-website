#!/usr/bin/env node
/**
 * Image/PDF assets are kept OUT of this repository.
 *
 * Source of truth : Google Drive → "APH Website — Assets" (see docs/ASSETS.md)
 * On the server   : /srv/aph/assets           (APH_ASSETS_DIR), synced from Drive by rclone
 * In the browser  : /wp-content/uploads/...   (same host) or NUXT_PUBLIC_ASSET_BASE (CDN)
 *
 * Commands
 *   npm run assets:plan       # what the catalogue needs vs what is on disk
 *   npm run assets:fetch      # download missing files from the source URLs (needs internet)
 *   npm run assets:manifest   # write assets-manifest.json (path, bytes, sha256) — upload this to Drive
 *   npm run assets:verify     # every catalogue image exists + manifest matches (CI-friendly)
 *   npm run assets:drive      # print the rclone commands to push/pull the Drive folder
 *
 * Exit codes: 0 ok · 1 missing/mismatch
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, stat, readdir } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { dirname, join, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CATALOG = join(ROOT, 'server/data/catalog.json')
const ASSETS_DIR = resolve(process.env.APH_ASSETS_DIR || join(ROOT, '.assets'))
const MANIFEST = join(ASSETS_DIR, 'assets-manifest.json')
const SOURCE_ORIGIN = (process.env.APH_ASSET_SOURCE || 'https://www.aph-ita.co.th').replace(/\/$/, '')

const argv = process.argv.slice(2)
const cmd = (argv.find((a) => !a.startsWith('--')) || 'plan').toLowerCase()
const CONCURRENCY = Number((argv.find((a) => a.startsWith('--concurrency=')) || '=4').split('=')[1])
const DRY = argv.includes('--dry-run')

const bold = (s) => `\x1b[1m${s}\x1b[0m`
const ok = (s) => `\x1b[32m✔\x1b[0m ${s}`
const warn = (s) => `\x1b[33m⚠\x1b[0m ${s}`
const bad = (s) => `\x1b[31m✖\x1b[0m ${s}`

/** WordPress upload path ("2026/08/x.jpg") is the asset key everywhere: Drive folder, disk, URL. */
function assetKey(url) {
  const m = /\/wp-content\/uploads\/(.+)$/.exec(String(url || ''))
  if (m) return m[1].replace(/^\/+/, '')
  if (/^\/?images\//.test(url || '')) return String(url).replace(/^\/+/, '')
  return null
}

async function wanted() {
  const data = JSON.parse(await readFile(CATALOG, 'utf8'))
  const map = new Map() // key → { source, products: [] }
  const add = (url, owner) => {
    const key = assetKey(url)
    if (!key) return
    if (!map.has(key)) map.set(key, { key, source: /^https?:/i.test(url) ? url : `${SOURCE_ORIGIN}/wp-content/uploads/${key}`, owners: [] })
    if (owner) map.get(key).owners.push(owner)
  }
  for (const p of data.products || []) for (const img of p.images || []) add(img.url, p.sku || p.slug)
  for (const post of data.posts || []) add(post.image, post.slug)
  for (const c of data.catalogs || []) add(c.image, c.title)
  for (const group of Object.values(data.banners || {})) for (const b of group || []) add(b.image, b.title)
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key))
}

const localPath = (key) => join(ASSETS_DIR, 'wp-content', 'uploads', key)

async function exists(p) {
  try { await stat(p); return true } catch { return false }
}

async function sha256(file) {
  const hash = createHash('sha256')
  hash.update(await readFile(file))
  return hash.digest('hex')
}

// ── commands ──────────────────────────────────────────────────────────────
async function plan() {
  const list = await wanted()
  let present = 0
  const missing = []
  for (const item of list) {
    if (await exists(localPath(item.key))) present++
    else missing.push(item)
  }
  console.log(`\n${bold('assets')}  ${ASSETS_DIR}`)
  console.log(`  ต้องมี ${list.length} ไฟล์ · มีแล้ว ${present} · ขาด ${missing.length}\n`)
  for (const m of missing.slice(0, 12)) console.log(`  ${warn('ขาด')} ${m.key}  ${m.owners.slice(0, 3).join(', ')}`)
  if (missing.length > 12) console.log(`  … อีก ${missing.length - 12} ไฟล์`)
  console.log(missing.length
    ? `\n  วิธีเอามา: npm run assets:fetch   ${DRY ? '(dry run)' : ''}\n  หรือ rclone sync gdrive:APH-Assets ${ASSETS_DIR}\n`
    : ok('ครบทุกไฟล์\n'))
  return missing.length ? 1 : 0
}

async function fetchAll() {
  const list = await wanted()
  const missing = []
  for (const item of list) if (!(await exists(localPath(item.key)))) missing.push(item)
  if (!missing.length) { console.log(ok('มีครบแล้ว — ไม่ต้องดึง\n')); return 0 }

  console.log(`\n${bold('fetch')}  ${missing.length} ไฟล์ → ${ASSETS_DIR}${DRY ? '  (dry run)' : ''}\n`)
  let okCount = 0
  const failures = []

  const worker = async () => {
    while (missing.length) {
      const item = missing.shift()
      const dest = localPath(item.key)
      if (DRY) { console.log(`  + ${item.key}`); okCount++; continue }
      try {
        await mkdir(dirname(dest), { recursive: true })
        const res = await fetch(item.source, { signal: AbortSignal.timeout(45000), headers: { 'user-agent': 'APH-AssetFetch/1.0' } })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        await pipeline(Readable.fromWeb(res.body), createWriteStream(dest))
        okCount++
        if (okCount % 25 === 0) console.log(`  … ${okCount}`)
      } catch (err) {
        failures.push({ key: item.key, reason: err.message })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, worker))

  console.log(`\n  ${okCount} ไฟล์สำเร็จ · ${failures.length} ล้มเหลว\n`)
  for (const f of failures.slice(0, 10)) console.log(`  ${bad(f.key)} ${f.reason}`)
  if (failures.length) {
    console.log('\n  ไฟล์ที่ล้มเหลวลองรันซ้ำได้ (สคริปต์ข้ามไฟล์ที่มีอยู่แล้ว) — ถ้ายังไม่ได้ ให้ใช้ rclone จากเครื่องที่ต่อเน็ตได้\n')
    return 1
  }
  console.log('  ต่อไป: npm run assets:manifest  แล้วอัปโหลด manifest ขึ้น Drive\n')
  return 0
}

async function manifest() {
  const list = await wanted()
  const files = []
  let totalBytes = 0
  for (const item of list) {
    const p = localPath(item.key)
    if (!(await exists(p))) continue
    const s = await stat(p)
    totalBytes += s.size
    files.push({ key: item.key, path: `wp-content/uploads/${item.key}`, bytes: s.size, sha256: await sha256(p) })
  }
  const doc = {
    generatedAt: new Date().toISOString(),
    assetsDir: ASSETS_DIR,
    sourceOrigin: SOURCE_ORIGIN,
    driveFolder: process.env.APH_DRIVE_FOLDER_ID || '',
    counts: { wanted: list.length, present: files.length, missing: list.length - files.length },
    totalBytes,
    files
  }
  await mkdir(ASSETS_DIR, { recursive: true })
  await writeFile(MANIFEST, JSON.stringify(doc, null, 2))
  console.log(ok(`manifest: ${relative(ROOT, MANIFEST) || MANIFEST}`))
  console.log(`  ${files.length}/${list.length} ไฟล์ · ${(totalBytes / 1048576).toFixed(1)} MB`)
  if (files.length < list.length) console.log(warn(`  ขาด ${list.length - files.length} ไฟล์ — manifest ยังใช้อ้างอิงได้แต่ยังไม่ครบ`))
  return 0
}

async function verify() {
  const list = await wanted()
  const missing = []
  for (const item of list) if (!(await exists(localPath(item.key)))) missing.push(item.key)
  let manifestOk = true
  let checked = 0
  if (await exists(MANIFEST)) {
    const doc = JSON.parse(await readFile(MANIFEST, 'utf8'))
    for (const f of doc.files || []) {
      const p = join(ASSETS_DIR, f.path)
      if (!(await exists(p))) { manifestOk = false; console.log(warn(`manifest อ้างไฟล์ที่ไม่มี: ${f.path}`)); continue }
      if ((await sha256(p)) !== f.sha256) { manifestOk = false; console.log(warn(`sha256 ไม่ตรง: ${f.path}`)) }
      checked++
    }
  } else {
    console.log(warn('ยังไม่มี manifest — รัน npm run assets:manifest'))
    manifestOk = false
  }
  console.log(`\n  catalogue ต้องการ ${list.length} ไฟล์ · ขาด ${missing.length}`)
  console.log(`  manifest ตรวจแล้ว ${checked} ไฟล์ · ${manifestOk ? 'ตรงกัน' : 'มีปัญหา'}\n`)
  if (missing.length) for (const m of missing.slice(0, 10)) console.log(`  ${bad('ขาด')} ${m}`)
  console.log(missing.length === 0 && manifestOk ? ok('assets ครบและตรงกับ manifest\n') : bad('assets ยังไม่พร้อม\n'))
  return missing.length === 0 && manifestOk ? 0 : 1
}

async function drive() {
  const folder = process.env.APH_DRIVE_FOLDER_ID || '1QafQG2G6OgQJcT_PN0Uw7A6icklWwrjU'
  console.log(`
${bold('Google Drive — "APH Website — Assets"')}
  folder id : ${folder}
  link      : https://drive.google.com/drive/folders/${folder}

${bold('1) ตั้ง rclone ครั้งเดียว (บนเครื่องที่มีเบราว์เซอร์)')}
  rclone config            # new remote → ชื่อ gdrive → type drive → ทำตามขั้นตอน

${bold('2) ดึงรูปจาก Drive ลงเซิร์ฟเวอร์ (แบบ read-only ตอน deploy)')}
  rclone sync gdrive:APH-Assets/wp-content/uploads ${ASSETS_DIR}/wp-content/uploads \\
    --drive-root-folder-id ${folder} --transfers 8 --checkers 16 --fast-list --progress

${bold('3) อัปโหลดไฟล์ใหม่ขึ้น Drive (หลัง npm run assets:fetch ถ้าเครื่องนี้ต่อเน็ตได้)')}
  rclone copy ${ASSETS_DIR}/wp-content/uploads gdrive:APH-Assets/wp-content/uploads \\
    --drive-root-folder-id ${folder} --transfers 8 --progress

${bold('4) ทางเลือกถ้าไม่อยากติดตั้ง rclone บนเซิร์ฟเวอร์')}
  npm run assets:fetch     # ดึงจากเว็บเดิมตรง ๆ (ใช้ได้หลัง cut-over เพราะ URL เดิมยัง 200 ผ่าน compat layer)
  หรืออัปโหลดขึ้น Drive จากเครื่องตัวเอง แล้วให้ hosting ดึงผ่าน rclone/API

${bold('หมายเหตุ')} อย่าใส่ลิงก์ Drive ตรง ๆ ใน <img src> — Drive ไม่ใช่ CDN (ช้า, มี limit, บางเบราว์เซอร์บล็อก)
  ใช้ Drive เป็น "ที่เก็บต้นฉบับ" แล้วให้ nginx/CDN เสิร์ฟจากไฟล์จริงเท่านั้น
`)
  return 0
}

const commands = { plan, fetch: fetchAll, manifest, verify, drive }
const run = commands[cmd]
if (!run) {
  console.error(`✖ unknown command "${cmd}" — use: ${Object.keys(commands).join(' | ')}`)
  process.exit(1)
}
process.exit(await run())
