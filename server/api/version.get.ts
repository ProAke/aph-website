/**
 * Which release is this instance running?
 *
 * `deploy/deploy.sh` writes version.json into every release directory, so this endpoint answers
 * "which PR / commit is live on this host?" without SSH. Used by `npm run version -- --all`.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export default defineEventHandler(async (event) => {
  setHeader(event, 'cache-control', 'no-store')

  let release: Record<string, unknown> | null = null
  try {
    release = JSON.parse(await readFile(join(process.cwd(), 'version.json'), 'utf8'))
  } catch {
    release = null
  }

  const store = await getStore().catch(() => null)
  const cfg = useRuntimeConfig()

  return {
    app: 'aph-website',
    // staging / uat / www — tells you instantly whether you are looking at the real site
    env: (release?.env as string) || process.env.APP_ENV || (cfg.public.robotsNoindex ? 'staging' : 'production'),
    host: (release?.host as string) || null,
    commit: (release?.commit as string) || process.env.APP_COMMIT || null,
    ref: (release?.ref as string) || null,
    release: (release?.release as string) || null,
    deployedAt: (release?.deployedAt as string) || null,
    indexable: !cfg.public.robotsNoindex,
    siteUrl: cfg.public.siteUrl,
    dataSource: store?.name || null,
    runtime: {
      node: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString()
    }
  }
})
