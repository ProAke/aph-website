/**
 * Where do images live?
 *
 * Policy (see docs/ASSETS.md): binary assets are NOT stored in this repository and NOT in the
 * container image. They live in a Google Drive folder per project, are pulled to the host once
 * (rclone or `npm run assets:fetch`), and served either from the host (nginx alias, default) or
 * from an external origin/CDN.
 *
 *   NUXT_PUBLIC_ASSET_BASE=https://cdn.aph-ita.co.th   → https://cdn.aph-ita.co.th/2026/08/x.jpg
 *   NUXT_PUBLIC_ASSET_BASE=                           → /wp-content/uploads/2026/08/x.jpg (same host)
 *
 * WordPress-style paths are preserved on purpose: a URL that worked before the migration still
 * works after it, and the same file name maps 1:1 to the Drive folder.
 */
export function assetBase(): string {
  return String(useRuntimeConfig().public.assetBase || '').replace(/\/+$/, '')
}

export function assetUrl(url: string | null | undefined): string | null {
  if (!url) return null
  const base = assetBase()
  if (!base) return url

  const uploads = /\/wp-content\/uploads\/(.+)$/.exec(url)
  if (uploads) return `${base}/${uploads[1]}`

  if (/^https?:\/\//i.test(url)) return url // already absolute (or a Drive/CDN link)
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`
}

export function assetUrls(urls: (string | null | undefined)[] | null | undefined): string[] {
  return (urls || []).map((u) => assetUrl(u)).filter((u): u is string => !!u)
}
