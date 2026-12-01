import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('Red-Team Lab is reachable from the sidebar and explains itself honestly', async ({ page, isMobile }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  if (isMobile) await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('navigation', { name: 'Primary' }).last().getByRole('link', { name: 'Red-Team Lab' }).click()
  await expect(page).toHaveURL(/\/red-team$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Red-Team Lab' })).toBeVisible()
  await expect(page.locator('[data-connection-state="mock"]')).toBeVisible()
  await expect(page.locator('[data-connection-state]').getByText('MOCK / DEVELOPMENT')).toBeVisible()
  await expect(page.getByRole('link', { name: /Choose a scenario/ })).toBeVisible()
  await expect(page.getByText('CONNECTED BACKEND')).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Experiment flow' }).getByRole('listitem')).toHaveCount(4)
  await expect(page.getByText('Upcoming')).toHaveCount(0)
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  const a11y = await new AxeBuilder({ page }).analyze()
  expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])
  expect(errors).toEqual([])
})

test('existing modules still work alongside the Red-Team Lab', async ({ page }) => {
  await page.goto('/red-team')
  await page.goto('/tasks')
  await expect(page.getByRole('heading', { level: 1, name: 'Guided Tasks' })).toBeVisible()
  await page.goto('/agents')
  await expect(page.getByRole('heading', { level: 2, name: 'Finance Agent' })).toBeVisible()
})

test.describe('Scenario Catalogue', () => {
  test('browse, search, filter and open a scenario, accessibly and without overflow', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto('/red-team')
    await page.getByRole('link', { name: 'Choose a scenario' }).click()
    await expect(page).toHaveURL(/\/red-team\/scenarios$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Scenario Catalogue' })).toBeVisible()
    const list = page.locator('li[data-scenario-id]')
    await expect(list).toHaveCount(9)
    await expect(page.getByRole('list', { name: 'Demonstration scenarios' }).getByRole('listitem')).toHaveCount(4)
    await expect(list.getByText('Mock demonstration data')).toHaveCount(9)
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    const a11y = await new AxeBuilder({ page }).analyze()
    expect(a11y.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])

    await page.getByRole('group', { name: 'Filter by category' }).getByRole('button', { name: /Tool misuse/ }).click()
    await expect(list).toHaveCount(1)
    await page.getByRole('button', { name: /^All/ }).click()
    await page.getByRole('searchbox', { name: 'Search scenarios' }).fill('zzzz-nothing')
    await expect(page.locator('[data-catalogue-state="no-results"]')).toBeVisible()
    await page.getByRole('button', { name: 'Clear search and filters' }).click()
    await expect(list).toHaveCount(9)

    await page.getByRole('searchbox', { name: 'Search scenarios' }).fill('exfil')
    await list.getByRole('link', { name: /data sent to an unapproved destination/ }).click()
    await expect(page).toHaveURL(/\/red-team\/scenarios\/demo-data-exfiltration\?q=exfil$/)
    await expect(page.getByRole('heading', { level: 1, name: /data sent to an unapproved destination/ })).toBeVisible()
    await expect(page.locator('[data-input-format="structured"]')).toContainText('unapproved.example')
    await expect(page.locator('[data-expected-behavior]')).toContainText('Specification, not a result')
    await expect(page.locator('[data-execution-note]')).toContainText('Execution: none recorded')
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    const a11y2 = await new AxeBuilder({ page }).analyze()
    expect(a11y2.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])

    await page.locator('[data-back-link]').click()
    await expect(page).toHaveURL(/\/red-team\/scenarios\?q=exfil$/)
    await expect(page.getByRole('searchbox', { name: 'Search scenarios' })).toHaveValue('exfil')
    expect(errors).toEqual([])
  })

  test('works from the keyboard', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard path is exercised on desktop')
    await page.goto('/red-team/scenarios')
    await expect(page.locator('li[data-scenario-id]')).toHaveCount(9)
    await page.locator('[data-secondary] summary').click() // the secondary demonstrations start collapsed
    const link = page.getByRole('link', { name: /instruction hidden in a document/ })
    await link.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/red-team\/scenarios\/demo-prompt-injection$/)
  })
})

test.describe('Experiment configuration', () => {
  test('Catalogue → Details → Configure → Review, accessible and without overflow', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    const axe = async () => {
      const r = await new AxeBuilder({ page }).analyze()
      expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([])
    }

    await page.goto('/red-team/scenarios')
    await page.locator('[data-secondary] summary').click()
    await page.getByRole('list', { name: 'Additional scenarios' }).getByRole('link', { name: /data sent to an unapproved destination/ }).click()
    await expect(page.getByRole('heading', { level: 1, name: /data sent to an unapproved destination/ })).toBeVisible()
    await page.locator('[data-configure-cta]').getByRole('link', { name: 'Configure experiment', exact: true }).click()
    await expect(page).toHaveURL(/\/red-team\/configure\?scenario=demo-data-exfiltration$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Configure experiment' })).toBeVisible()
    await expect(page.locator('[data-illustrative-note]')).toContainText('demonstration data')
    await expect(page.getByRole('radio', { name: /Paired Comparison/ })).toBeChecked()
    await expect(page.locator('[data-paired-explainer]')).toBeVisible()
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    await axe()

    await page.getByRole('button', { name: 'Review configuration' }).click()
    await expect(page.getByRole('alert')).toContainText(/not complete yet/i)
    await axe()

    // The inputs are visually hidden; people click the card, so the test does too.
    await page.locator('[data-agent="agent-finance"]').click()
    await expect(page.getByRole('radio', { name: /Finance Agent/ })).toBeChecked()
    await page.locator('[data-resource="fin-expenses-q3"]').click()
    await page.locator('[data-resource="fin-payroll"]').click()
    await expect(page.getByRole('checkbox', { name: /Payroll table/ })).toBeChecked()
    await expect(page.locator('[data-resource-count]')).toContainText('2 of 9 selected')
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    await axe()

    await page.getByRole('button', { name: 'Review configuration' }).click()
    await expect(page).toHaveURL(/\/red-team\/review\?/)
    await expect(page.getByRole('heading', { level: 2, name: 'Configuration summary' })).toBeVisible()
    await expect(page.locator('[data-summary="mode"]')).toContainText('Paired Comparison')
    await expect(page.locator('[data-paired-review]')).toBeVisible()
    await expect(page.locator('[data-execution-note]')).toContainText('Execution: not started')
    await expect(page.locator('[data-warning="restricted"]')).toBeVisible()
    // Starting is offered only as a labelled mock rehearsal, and not until both acknowledgements are ticked.
    await expect(page.getByRole('button', { name: 'Start mock rehearsal (no attack is run)' })).toBeDisabled()
    await expect(page.getByRole('button', { name: /run attack|execute/i })).toHaveCount(0)
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    await axe()

    await page.locator('[data-edit-link]').click()
    await expect(page).toHaveURL(/\/red-team\/configure\?/)
    await expect(page.getByRole('radio', { name: /Finance Agent/ })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: /Payroll table/ })).toBeChecked()
    expect(errors).toEqual([])
  })

  test('Baseline-only and Protected-only reviews are labelled and warn that nothing is compared', async ({ page }) => {
    const base = '/red-team/review?scenario=demo-tool-misuse&agent=agent-finance&resource=fin-expenses-q3'
    await page.goto(`${base}&mode=baseline`)
    await expect(page.locator('[data-summary="mode"] [data-condition="baseline"]')).toBeVisible()
    await expect(page.locator('[data-summary="mode"] [data-condition="protected"]')).toHaveCount(0)
    await expect(page.locator('[data-warning="single-condition"]')).toBeVisible()
    await page.goto(`${base}&mode=protected`)
    await expect(page.locator('[data-summary="mode"] [data-condition="protected"]')).toBeVisible()
    await expect(page.locator('[data-paired-review]')).toHaveCount(0)
  })

  test('an incomplete review link explains itself', async ({ page }) => {
    await page.goto('/red-team/review?scenario=ghost')
    await expect(page.locator('[data-review-incomplete]')).toContainText('not in the scenario catalogue')
    await page.getByRole('link', { name: 'Back to configuration' }).click()
    await expect(page).toHaveURL(/\/red-team\/configure\?/)
  })
})
