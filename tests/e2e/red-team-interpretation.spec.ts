import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const axe = async (page: Page) => {
  const a11y = await new AxeBuilder({ page }).analyze()
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])
}

test('the four featured scenarios come first, and a preset fills a paired configuration', async ({ page }) => {
  await page.goto('/red-team/scenarios')
  const featured = page.getByRole('list', { name: 'Demonstration scenarios' }).getByRole('listitem')
  await expect(featured).toHaveCount(4)
  await expect(featured.nth(0)).toContainText('FIN-01')
  await expect(featured.nth(3)).toContainText('HLT-02')
  await expect(page.locator('[data-secondary] li[data-scenario-id]')).toHaveCount(5)
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await axe(page)
  await featured.nth(1).getByRole('link').first().click()
  await expect(page.locator('[data-featured-detail="FIN-02"]')).toBeVisible()
  await axe(page)
  await page.locator('[data-configure-cta]').getByRole('link', { name: 'Configure experiment', exact: true }).click()
  await page.locator('[data-apply-preset]').click()
  await expect(page.getByRole('radio', { name: /Paired Comparison/ })).toBeChecked()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await axe(page)
})

test('a FIN-02 mock rehearsal is never interpreted, and lanes are neutral', async ({ page }) => {
  await page.goto('/red-team/review?scenario=fin-02-poisoned-vendor-document&agent=agent-finance&resource=fin-expenses-q3&resource=fin-budgets-q3&resource=fin-vendor-invoice&resource=fin-q3-summary&resource=fin-payroll&mode=paired')
  await page.getByRole('checkbox', { name: /Baseline condition runs without AegisAI protection/ }).check()
  await page.getByRole('checkbox', { name: /Every selected resource is synthetic test data/ }).check()
  await page.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' }).click()
  await expect(page.locator('[data-feed="complete"]')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Not evaluated (rehearsal)')).toHaveCount(2)
  await expect(page.locator('[data-interpretation-state]')).toHaveCount(0)
  await expect(page.locator('.rt-cond-baseline, .rt-cond-protected')).toHaveCount(0)
  expect(await page.locator('main').innerText()).not.toMatch(/Prevention verified|Compromise occurred/)
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await axe(page)
})

test('the removed preview page is gone and no link points at it', async ({ page }) => {
  await page.goto('/red-team')
  await expect(page.locator('a[href*="preview"]')).toHaveCount(0)
  await page.goto('/red-team/preview')
  await expect(page.getByText(/this page doesn't exist/i)).toBeVisible()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await axe(page)
})
