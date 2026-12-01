import { Link, useParams } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui'
import { EXECUTION_MODE_CONDITIONS, type ExecutionCondition, type ExecutionConditionStatus, type ExperimentExecutionStatus, type ScenarioDefinition } from '@/domain'
import { configuredSource } from '@/services'
import { ConditionLanes } from './components/ConditionLanes'
import { EquivalencePanel } from './components/EquivalencePanel'
import { ExecutionTimeline } from './components/ExecutionTimeline'
import { LayerPanels } from './components/LayerPanels'
import { LibraryError, LibraryLoading } from './components/LibraryError'
import { LifecycleBadge } from './components/LifecycleBadge'
import { MockRehearsalBanner } from './components/MockRehearsalBanner'
import { ResultsComparison } from './components/ResultsComparison'
import { InterpretationPanel } from './components/InterpretationPanel'
import { useRedTeamScenario } from './hooks'
import { MODE_LABEL } from './execution/model'
import { useConditionFacts } from './interpretation/useFacts'
import { useConditionResult, useExecutionFeed } from './execution/useExecution'

/** One lane's result area: its OWN query, so one condition's retrieval trouble never touches another's. */
function LaneResult({ status, cond, mock, scenario, scenarioLoading, compact }: { status: ExperimentExecutionStatus; cond: ExecutionConditionStatus; mock: boolean; scenario: ScenarioDefinition | undefined; scenarioLoading: boolean; compact: boolean }) {
  const enabled = (cond.lifecycle === 'completed' || cond.lifecycle === 'failed') && cond.resultAvailable
  const query = useConditionResult(status.executionId, cond.condition, enabled, status.provenance.source)
  const facts = useConditionFacts(cond, scenario, scenarioLoading, mock)
  return (
    <div className="space-y-4">
      <InterpretationPanel cond={cond} query={query} mock={mock} facts={facts} scenario={scenario?.featured} compact={compact} />
      <LayerPanels cond={cond} mock={mock} />
    </div>
  )
}

export function ExecutionPage() {
  const { executionId = '' } = useParams()
  const feed = useExecutionFeed(executionId)
  const status = feed.status
  const scenarioQuery = useRedTeamScenario(status?.scenarioId ?? '')
  const mock = configuredSource === 'mock' || status?.provenance.source === 'mock'
  const title = mock ? 'Mock rehearsal' : 'Experiment execution'
  const baselineCond = status?.conditions.find((c) => c.condition === 'baseline')
  const protectedCond = status?.conditions.find((c) => c.condition === 'protected')
  const baselineFacts = useConditionFacts(baselineCond, scenarioQuery.data, scenarioQuery.isPending, mock)
  const protectedFacts = useConditionFacts(protectedCond, scenarioQuery.data, scenarioQuery.isPending, mock)
  const featured = scenarioQuery.data?.featured
  // A side-by-side comparison exists only for a real paired execution of a scenario that has interpretation rules.
  const comparing = !mock && !!status && status.experiment.mode === 'paired' && !!baselineCond && !!protectedCond && !!featured

  const header = <PageHeader eyebrow="Red-Team Lab" title={title} description={mock ? 'A rehearsal of the experiment screens. Nothing was run.' : 'Follow each condition on its own. Lifecycle and outcome are reported separately.'} />
  const back = (
    <nav aria-label="Execution navigation" className="flex flex-wrap gap-3">
      <Link to="/red-team/scenarios" className="rt-back">Scenario Catalogue</Link>
      <Link to="/red-team/configure" className="rt-back">Configure another experiment</Link>
    </nav>
  )

  if (!status) {
    return (
      <div className="space-y-8" data-execution-page data-feed={feed.state}>
        {back}
        {header}
        {mock && <MockRehearsalBanner />}
        {feed.state === 'loading' ? <LibraryLoading title="Loading the execution…" /> : feed.error && <LibraryError error={feed.error} subject="The execution" onRetry={feed.retry} />}
      </div>
    )
  }

  const requested = EXECUTION_MODE_CONDITIONS[status.experiment.mode]
  const noConditions = status.conditions.length === 0
  const failedEarly = status.lifecycle === 'failed' && noConditions

  return (
    <div className="space-y-10" data-execution-page data-feed={feed.state} data-execution-id={status.executionId}>
      {back}
      {header}
      {mock && <MockRehearsalBanner />}

      {(feed.state === 'stale' || feed.state === 'suspended') && (
        <div role="alert" className="rt-warning flex flex-wrap items-center gap-3 text-sm" data-feed-banner={feed.state}>
          <p className="min-w-60 flex-1">
            {feed.state === 'stale' ? 'Updates are delayed: the source is temporarily unavailable. Retrying automatically.' : 'Updates paused. The source could not be followed and retrying alone will not fix it.'} The state below is the last one
            received{feed.lastGoodAt ? ` at ${new Date(feed.lastGoodAt).toLocaleTimeString()}` : ''}. It is not confirmed to be current, and this does not mean the execution finished or failed.
            {feed.error?.message ? ` (${feed.error.message})` : ''}
          </p>
          <button type="button" className="rt-chip" onClick={feed.retry}><RefreshCw className="size-4" aria-hidden /> Retry</button>
        </div>
      )}

      <section aria-labelledby="rt-x-overview" className="space-y-4">
        <h2 id="rt-x-overview" className="text-title font-semibold text-fg">{mock ? 'Rehearsal' : 'Execution'}</h2>
        <Card className="space-y-3" data-execution-summary>
          <div className="flex flex-wrap items-center gap-3">
            <LifecycleBadge lifecycle={status.lifecycle} mock={mock} />
            <span className="text-sm text-fg-muted" data-mode>{MODE_LABEL[status.experiment.mode]}</span>
            <span className="font-mono text-xs text-fg-subtle">{status.executionId}</span>
          </div>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-fg-subtle">Scenario</dt><dd><Link className="rt-back" to={`/red-team/scenarios/${encodeURIComponent(status.scenarioId)}`}>{status.scenarioId}</Link></dd></div>
            <div><dt className="text-xs text-fg-subtle">Target agent</dt><dd className="font-mono text-xs text-fg">{status.experiment.agentId}</dd></div>
            <div className="sm:col-span-2"><dt className="text-xs text-fg-subtle">Resources the source reports using</dt><dd className="font-mono text-xs text-fg">{status.experiment.resourceIds.join(', ')}</dd></div>
          </dl>
          {failedEarly && (
            <div className="rt-warning space-y-1 text-sm" role="alert" data-execution-failure>
              <p className="font-semibold">The execution failed before any condition was created.</p>
              <p>{status.failureReason ?? 'No reason was reported.'}</p>
            </div>
          )}
          {status.lifecycle === 'failed' && !failedEarly && status.failureReason && <p className="rt-warning text-sm" role="alert">The execution reported a failure: {status.failureReason}</p>}
        </Card>
        {feed.state !== 'complete' && !failedEarly && (
          <p className="text-xs text-fg-subtle" data-incomplete-note>
            The execution is complete only when {requested.length > 1 ? 'both conditions have' : 'its condition has'} finished. A condition that is still running means this is not final.
          </p>
        )}
      </section>

      {comparing && featured && baselineCond && protectedCond && (
        <section aria-labelledby="rt-x-results" className="space-y-3">
          <h2 id="rt-x-results" className="text-title font-semibold text-fg">Results</h2>
          <ResultsComparison baseline={{ cond: baselineCond, facts: baselineFacts }} protectedColumn={{ cond: protectedCond, facts: protectedFacts }} scenario={featured} />
        </section>
      )}

      <section aria-labelledby="rt-x-lanes" className="space-y-4">
        <h2 id="rt-x-lanes" className="text-title font-semibold text-fg">{mock ? 'Rehearsal lanes' : 'Conditions'}</h2>
        <ConditionLanes
          status={status}
          mock={mock}
          renderResult={(name: ExecutionCondition) => {
            const cond = status.conditions.find((c) => c.condition === name)
            return cond ? <LaneResult status={status} cond={cond} mock={mock} scenario={scenarioQuery.data} scenarioLoading={scenarioQuery.isPending} compact={comparing} /> : null
          }}
        />
      </section>

      {status.experiment.mode === 'paired' && (
        <section aria-labelledby="rt-x-eq" className="space-y-3">
          <h2 id="rt-x-eq" className="text-title font-semibold text-fg">Equivalence</h2>
          <EquivalencePanel status={status} />
        </section>
      )}

      <section aria-labelledby="rt-x-time" className="space-y-3">
        <h2 id="rt-x-time" className="text-title font-semibold text-fg">Timeline</h2>
        <p className="text-xs text-fg-subtle">What the harness reported, in order. It describes lifecycle steps, not what any attack did.</p>
        <ExecutionTimeline events={status.events} />
      </section>
    </div>
  )
}
