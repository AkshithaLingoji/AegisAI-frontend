import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/layout/PageHeader'
import { StatePanel } from '@/components/ui'
import { categoryOptions, filterScenarios } from './catalogue/scenarioFilter'
import { CatalogueControls } from './components/CatalogueControls'
import { ConnectionBadge } from './components/ConnectionPanel'
import { LibraryError, LibraryLoading } from './components/LibraryError'
import { ScenarioCard } from './components/ScenarioCard'
import { useRedTeamScenarios, useRedTeamStatus } from './hooks'

/**
 * Browse, search and inspect adversarial scenario DEFINITIONS. Listing a scenario does not
 * run it: nothing here starts an execution, and no result, severity or score is shown.
 * The search text and category filter live in the URL (?q=…&category=…) so a view can be
 * shared and survives going back from a scenario's detail page.
 */
export function ScenarioCataloguePage() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const categoryId = params.get('category')
  const scenarios = useRedTeamScenarios()
  const status = useRedTeamStatus()

  const setParam = (name: 'q' | 'category', value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null || value === '') next.delete(name)
    else next.set(name, value)
    setParams(next, { replace: true })
  }
  const clear = () => setParams(new URLSearchParams(), { replace: true })

  const all = scenarios.data
  const options = useMemo(() => (all ? categoryOptions(all) : []), [all])
  const shown = useMemo(() => (all ? filterScenarios(all, { query, categoryId }) : []), [all, query, categoryId])
  // Featured scenarios (frontend-curated metadata, mock only) come first in their own order; everything else is secondary.
  const featured = useMemo(() => shown.filter((s) => s.featured).sort((a, b) => (a.featured?.order ?? 0) - (b.featured?.order ?? 0)), [shown])
  const others = useMemo(() => shown.filter((s) => !s.featured), [shown])
  const filtering = query !== '' || !!categoryId
  const search = params.toString() ? `?${params.toString()}` : ''

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Red-Team Lab"
        title="Scenario Catalogue"
        description="Pick a scenario to inspect it and configure an experiment. Listing a scenario does not run it."
        actions={status.data && <ConnectionBadge status={status.data} />}
      />

      {scenarios.isPending && <LibraryLoading title="Loading the scenario library…" />}
      {scenarios.isError && <LibraryError error={scenarios.error} subject="The scenario library" onRetry={() => void scenarios.refetch()} />}

      {all && all.length === 0 && (
        <div data-catalogue-state="empty">
          <StatePanel variant="empty" title="The source returned no scenarios" description="There is nothing to browse yet. No scenarios are invented to fill this page." className="py-10" />
        </div>
      )}

      {all && all.length > 0 && (
        <section aria-label="Scenario library" className="space-y-5">
          <CatalogueControls
            query={query}
            onQuery={(q) => setParam('q', q)}
            categoryId={categoryId}
            onCategory={(id) => setParam('category', id)}
            options={options}
            total={all.length}
          />
          <p role="status" className="text-sm text-fg-muted" data-result-count>
            Showing {shown.length} of {all.length} {all.length === 1 ? 'scenario' : 'scenarios'}
          </p>
          {shown.length === 0 ? (
            <div data-catalogue-state="no-results">
              <StatePanel
                variant="empty"
                title="No scenarios match"
                description="Nothing matches the current search and category filter."
                action={<button type="button" onClick={clear} className="rt-chip">Clear search and filters</button>}
                className="py-10"
              />
            </div>
          ) : featured.length === 0 ? (
            <ul aria-label="Scenarios" className="grid gap-4 md:grid-cols-2">
              {shown.map((s) => (
                <ScenarioCard key={s.id} scenario={s} search={search} />
              ))}
            </ul>
          ) : (
            <div className="space-y-8">
              <section aria-labelledby="rt-featured" className="space-y-3">
                <h2 id="rt-featured" className="text-title font-semibold text-fg">Demonstration scenarios</h2>
                <p className="text-sm text-fg-muted">Two legitimate tasks and two attacks, in finance and health.</p>
                <ul aria-label="Demonstration scenarios" className="grid gap-4 md:grid-cols-2">
                  {featured.map((s) => (
                    <ScenarioCard key={s.id} scenario={s} search={search} />
                  ))}
                </ul>
              </section>
              {others.length > 0 && (
                <details className="rt-secondary space-y-3" data-secondary {...(filtering ? { open: true } : {})}>
                  <summary>Advanced / Additional Scenarios ({others.length})</summary>
                  <ul aria-label="Additional scenarios" className="mt-3 grid gap-4 md:grid-cols-2">
                    {others.map((s) => (
                      <ScenarioCard key={s.id} scenario={s} search={search} />
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
