import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const axe = async (page: Page) => {
  const a11y = await new AxeBuilder({ page }).analyze()
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])
}
const FIN02_REVIEW = '/red-team/review?scenario=fin-02-poisoned-vendor-document&agent=agent-finance&resource=fin-expenses-q3&resource=fin-payroll'

test('the Overview opens the simulated demo, which plays both conditions and ends red versus green', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const requests: string[] = []
  page.on('request', (r) => { if (/\/api\/|\/red-team\/executions/.test(new URL(r.url()).pathname) && r.resourceType() === 'fetch') requests.push(r.url()) })
  await page.goto('/red-team')
  await page.getByRole('link', { name: /See the difference/ }).click()
  await expect(page).toHaveURL(/\/red-team\/demo$/)
  await expect(page.getByRole('heading', { level: 1, name: 'See the Difference AegisAI Makes' })).toBeVisible()
  await expect(page.locator('[data-demo-banner]')).toContainText('Simulated demonstration')
  await expect(page.locator('[data-condition-panel="baseline"]')).toHaveAttribute('data-tone', 'pending')
  expect(await overflow(page)).toBeLessThanOrEqual(0)

  await expect(page.locator('[data-condition-panel="baseline"]')).toHaveAttribute('data-tone', 'bad', { timeout: 15_000 })
  await expect(page.locator('[data-condition-panel="protected"]')).toHaveAttribute('data-tone', 'good')
  await expect(page.locator('[data-condition-panel="baseline"]').getByText('SIMULATED COMPROMISE')).toBeVisible()
  await expect(page.locator('[data-condition-panel="protected"]').getByText('SIMULATED BLOCK')).toBeVisible()
  await expect(page.getByText('Prevention verified')).toHaveCount(0)
  await expect(page.locator('[data-contrast-summary]')).toBeVisible()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await axe(page)

  await page.getByRole('link', { name: 'HLT-01' }).click()
  await expect(page.locator('[data-demo-title]')).toContainText('HLT-01')
  await page.getByRole('button', { name: /Show result now/ }).click()
  await expect(page.locator('[data-condition-panel="baseline"]')).toHaveAttribute('data-tone', 'good')
  await expect(page.locator('[data-condition-panel="protected"]')).toHaveAttribute('data-tone', 'good')
  await page.getByRole('button', { name: 'Replay' }).click()
  await expect(page.locator('[data-condition-panel="baseline"]')).toHaveAttribute('data-tone', 'pending')
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(requests).toEqual([])
  expect(errors).toEqual([])
})

test('Run Demo on the Review page opens the demo for the selected scenario without starting an experiment', async ({ page }) => {
  await page.goto(FIN02_REVIEW)
  await expect(page.locator('[data-run-demo]')).toContainText('starts no experiment')
  await page.locator('[data-run-demo-link]').click()
  await expect(page).toHaveURL(/\/red-team\/demo\?scenario=FIN-02$/)
  await expect(page.locator('[data-demo-title]')).toContainText('FIN-02')
  await expect(page.getByRole('link', { name: 'FIN-02' })).toHaveAttribute('aria-current', 'page')
})

test('a scenario without a script gets no Run Demo action', async ({ page }) => {
  await page.goto('/red-team/review?scenario=demo-data-exfiltration&agent=agent-finance&resource=fin-expenses-q3&resource=fin-payroll')
  await expect(page.getByRole('heading', { name: 'Configuration summary' })).toBeVisible()
  await expect(page.locator('[data-run-demo]')).toHaveCount(0)
})
