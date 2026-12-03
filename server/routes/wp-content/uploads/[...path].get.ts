/**
 * Keeps historical WordPress media URLs alive:
 *   /wp-content/uploads/2026/08/AC3F-1.jpg
 *
 * Resolution order:
 *   1. the asset directory on this host (APH_ASSETS_DIR, default /srv/aph/assets) — populated by
 *      `rclone sync` from the Google Drive folder "APH Website — Assets" (see docs/ASSETS.md)
 *   2. Nitro storage (`assets:server`) for old installs that mirrored files into /public
 *   3. proxy to the still-running WordPress origin (NUXT_LEGACY_ORIGIN)
 *
 * Images are deliberately NOT part of the git repository or the build: they are fetched from Drive
 * (or from the old site) once per host, then served from disk by nginx or by this route.
 */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif',
  '.pdf': 'application/pdf', '.zip': 'application/zip'
}

export default defineEventHandler(async (event) => {
  const path = getRouterParam(event, 'path') || ''
  const cfg = useRuntimeConfig()
  const assetsDir = String(process.env.APH_ASSETS_DIR || '/srv/aph/assets')

  // 1) files synced from Drive — never allow "../" to escape the directory
  const safe = normalize(path).replace(/^(\.\.[/\\])+/, '')
  const file = join(assetsDir, 'wp-content', 'uploads', safe)
  if (file.startsWith(join(assetsDir, 'wp-content', 'uploads'))) {
    try {
      const info = await stat(file)
      if (info.isFile()) {
        setHeader(event, 'content-type', MIME[extname(file).toLowerCase()] || 'application/octet-stream')
        setHeader(event, 'content-length', String(info.size))
        setHeader(event, 'cache-control', 'public, max-age=31536000, immutable')
        return sendStream(event, createReadStream(file))
      }
    } catch {
      /* not on disk → keep looking */
    }
  }

  // 2) legacy mirror inside /public (older installs)
  const local = await useStorage('assets:server').getItemRaw(`images/wp-content/uploads/${path}`)
  if (local) {
    setHeader(event, 'cache-control', 'public, max-age=31536000, immutable')
    return local
  }

  // 3) still-running WordPress
  if (cfg.legacyOrigin) {
    const origin = String(cfg.legacyOrigin).replace(/\/$/, '')
    setHeader(event, 'cache-control', 'public, max-age=86400')
    return proxyRequest(event, `${origin}/wp-content/uploads/${path}`)
  }

  throw createError({ statusCode: 404, statusMessage: 'ไม่พบไฟล์นี้' })
})
