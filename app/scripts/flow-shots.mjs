// Снимки потока первого открытия и разделов: node scripts/flow-shots.mjs [url] [outDir] [theme] [scale]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const [base = 'http://localhost:5173', out = 'shots', theme = 'light', scale = '1'] = process.argv.slice(2)
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(scale), colorScheme: theme })
const page = await ctx.newPage()
const shot = async (name, wait = 900) => {
  await page.waitForTimeout(wait)
  await page.screenshot({ path: `${out}/${theme}-${name}.png` })
}
await page.goto(`${base}/?first=1`)
await shot('01-gift', 1200)
for (let i = 0; i < 3; i++) {
  await page.locator('.box-stage').click()
  await page.waitForTimeout(650)
}
await shot('02-gift-open', 200)
await shot('03-envelope', 1800)
await page.locator('.envelope-btn').click()
await shot('04-letter', 6000)
await page.getByText('В наш дом').click()
await shot('05-splash', 2600)
await shot('06-home', 3600)
for (const [i, t] of [['07', 'Любовь'], ['08', 'Память'], ['09', 'Планы']]) {
  await page.getByRole('navigation').getByText(t).click()
  await shot(`${i}-${t}`, 600)
}
await page.getByRole('navigation').getByText('Мы').click()
await page.getByLabel('Настройки').click()
await shot('10-settings', 700)
await page.getByLabel('Закрыть').click()
await page.waitForTimeout(500)
await page.getByRole('navigation').getByText('Чат').click()
await shot('11-chat', 700)
await browser.close()
