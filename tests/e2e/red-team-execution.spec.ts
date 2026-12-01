import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const axe = async (page: Page) => {
  const a11y = await new AxeBuilder({ page }).analyze()
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])
}
const REVIEW = '/red-team/review?scenario=demo-data-exfiltration&agent=agent-finance&resource=fin-expenses-q3&resource=fin-payroll'
const FORBIDDEN = /attack succeeded|\bblocked\b|executed successfully|agent ran|\bpassed\b/i

test('a Paired mock rehearsal is one execution with two independently tracked lanes, and never looks like a real run', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${REVIEW}&mode=paired`)
  const start = page.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' })
  await expect(start).toBeDisabled()
  await page.getByRole('checkbox', { name: /Baseline condition runs without AegisAI protection/ }).check()
  await expect(start).toBeDisabled()
  await page.getByRole('checkbox', { name: /Every selected resource is synthetic test data/ }).check()
  await expect(start).toBeEnabled()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await axe(page)
  await start.click()

  await expect(page).toHaveURL(/\/red-team\/executions\/rehearsal-\d+$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Mock rehearsal' })).toBeVisible()
  const banner = page.locator('[data-mock-rehearsal]')
  await expect(banner).toContainText('No attack was delivered')
  await expect(banner).toContainText('No agent was invoked')
  await expect(banner).toContainText('No security evaluation occurred')
  await expect(page.locator('[data-lane="baseline"]')).toBeVisible()
  await expect(page.locator('[data-lane="protected"]')).toBeVisible()
  await expect(page.locator('[data-incomplete-note]')).toBeVisible()

  // The two lanes finish on their own schedules; the execution is complete only when both have.
  await expect(page.locator('[data-lane="baseline"]')).toHaveAttribute('data-lane-lifecycle', 'completed', { timeout: 15_000 })
  await expect(page.locator('[data-feed="complete"]')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-lane="protected"]')).toHaveAttribute('data-lane-lifecycle', 'completed')
  await expect(page.locator('[data-incomplete-note]')).toHaveCount(0)

  await expect(page.locator('[data-outcome="unknown"]')).toHaveCount(2, { timeout: 10_000 })
  await expect(page.locator('[data-outcome="evaluated"]')).toHaveCount(0)
  await expect(page.locator('[data-outcome="unknown"]').first()).toContainText('Unknown')
  await expect(page.locator('[data-evidence="none"]')).toHaveCount(2)
  await expect(page.locator('[data-layers]')).toHaveCount(0)
  await expect(page.getByText('Declared, not verified')).toHaveCount(5)
  await expect(page.locator('[data-equivalence-disclaimer]')).toContainText('do not independently prove')
  await expect(page.getByRole('list', { name: 'Execution timeline' }).getByRole('listitem')).toHaveCount(7)
  await expect(page.getByText('Completed', { exact: true })).toHaveCount(0)
  expect(await page.locator('main').innerText()).not.toMatch(FORBIDDEN)
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await axe(page)
  expect(errors).toEqual([])

  // Mock history is session-only: a full reload clears it, and the Overview says nothing has been run.
  await page.goto('/red-team')
  await expect(page.getByRole('link', { name: /Choose a scenario/ })).toBeVisible()
})

test('a Protected-only rehearsal needs no acknowledgement and shows a single lane without a comparison', async ({ page }) => {
  await page.goto(`${REVIEW}&mode=protected`)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await page.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' }).click()
  await expect(page).toHaveURL(/\/red-team\/executions\/rehearsal-\d+$/)
  await expect(page.locator('[data-lane="protected"]')).toBeVisible()
  await expect(page.locator('[data-lane="baseline"]')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Equivalence' })).toHaveCount(0)
  await expect(page.locator('[data-feed="complete"]')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-outcome="unknown"]')).toHaveCount(1, { timeout: 10_000 })
  await axe(page)
})

test('a Baseline-only rehearsal requires both acknowledgements', async ({ page }) => {
  await page.goto(`${REVIEW}&mode=baseline`)
  const start = page.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' })
  await expect(start).toBeDisabled()
  await page.getByRole('checkbox', { name: /Baseline condition runs/ }).check()
  await page.getByRole('checkbox', { name: /Every selected resource is synthetic/ }).check()
  await start.click()
  await expect(page.locator('[data-lane="baseline"]')).toBeVisible()
  await expect(page.locator('[data-lane="protected"]')).toHaveCount(0)
})

test('an unknown execution is reported, still labelled as a mock rehearsal', async ({ page }) => {
  await page.goto('/red-team/executions/does-not-exist')
  await expect(page.getByText(/The execution couldn't be loaded/)).toBeVisible()
  await expect(page.locator('[data-mock-rehearsal]')).toBeVisible()
})
