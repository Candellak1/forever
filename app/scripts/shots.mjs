// Снимает сравнительные листы вариантов: node scripts/shots.mjs [url] [outDir] [scale]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const base = process.argv[2] ?? 'http://localhost:5173'
const out = process.argv[3] ?? 'shots'
const scale = Number(process.argv[4] ?? 1)
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: scale })
for (const id of ['nav', 'bubbles', 'actions', 'glass']) {
  await page.goto(`${base}/?sheet=${id}`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.locator('.sheet').screenshot({ path: `${out}/${id}.png`, animations: 'disabled' })
}
await browser.close()
