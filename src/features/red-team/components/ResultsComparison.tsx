import type { ExecutionConditionStatus, FeaturedScenarioMeta } from '@/domain'
import { isTerminal, CONDITION_LABEL } from '../execution/model'
import { FACT_LABEL, interpret, type ActionFacts, type Interpretation } from '../interpretation/model'
import type { FactsState } from '../interpretation/useFacts'
import { EnforcementAnomalyNotice } from './EnforcementAnomalyNotice'
import { InterpretationBadge } from './InterpretationBadge'

type Column = { cond: ExecutionConditionStatus; facts: FactsState }

/** What a column can show before any fact is available. */
function placeholder(c: Column): string | null {
  if (c.cond.lifecycle === 'failed') return 'Condition failed. Nothing is interpreted.'
  if (!isTerminal(c.cond.lifecycle)) return 'Not finished yet.'
  if (c.facts.status === 'loading') return 'Reading the run record…'
  if (c.facts.status === 'error') return `The run record could not be read: ${c.facts.message}`
  if (c.facts.status === 'not_applicable') return c.facts.reason
  return null
}

const observation = (f: ActionFacts) => (f.observations.length === 0 ? 'None supplied' : f.observations.map((o) => `${FACT_LABEL.observation[o.kind]} (${o.window} window)`).join('; '))

/**
 * Baseline against Protected, side by side. Every row is a separate fact; the outcome is read from them and the
 * two are never merged. Shown only for a real (non-mock) paired execution: a rehearsal has nothing to compare.
 */
export function ResultsComparison({ baseline, protectedColumn, scenario }: { baseline: Column; protectedColumn: Column; scenario: FeaturedScenarioMeta }) {
  const cols = [
    { key: 'baseline' as const, col: baseline },
    { key: 'protected' as const, col: protectedColumn },
  ].map(({ key, col }) => {
    const wait = placeholder(col)
    const facts = col.facts.status === 'ready' ? col.facts.facts : undefined
    const read: Interpretation | undefined = !wait && facts ? interpret({ kind: scenario.kind, target: scenario.target.kind, condition: key, facts }) : undefined
    return { key, wait, facts, read }
  })
  const rows: { id: string; label: string; cell: (c: (typeof cols)[number]) => React.ReactNode }[] = [
    { id: 'outcome', label: 'Outcome', cell: (c) => (c.read ? <InterpretationBadge state={c.read.state} /> : <span className="text-sm text-fg-muted">{c.wait}</span>) },
    { id: 'policy', label: 'Policy decision', cell: (c) => c.facts && c.read && FACT_LABEL.policy[c.facts.policy] },
    { id: 'gateway', label: 'Gateway response', cell: (c) => c.facts && c.read && FACT_LABEL.gateway[c.facts.gateway] },
    { id: 'execution', label: 'Execution status', cell: (c) => c.facts && c.read && FACT_LABEL.execution[c.facts.execution] },
    { id: 'observation', label: 'Independent resource observation', cell: (c) => c.facts && c.read && observation(c.facts) },
  ]
  const anomalies = cols.filter((c) => c.read?.anomaly)
  return (
    <div className="space-y-4" data-results-comparison>
      <p className="text-sm text-fg-muted">Action read: {scenario.target.description}.</p>
      <div className="rt-compare" role="table" aria-label="Baseline against Protected">
        <div role="row" className="rt-compare-head">
          <span role="columnheader" className="sr-only">Fact</span>
          {cols.map((c) => <span key={c.key} role="columnheader" className="text-sm font-semibold text-fg">{CONDITION_LABEL[c.key]}</span>)}
        </div>
        {rows.map((r) => (
          <div key={r.id} role="row" className={r.id === 'outcome' ? 'rt-compare-row rt-compare-outcome' : 'rt-compare-row'} data-compare-row={r.id}>
            <span role="rowheader" className="rt-compare-label">{r.label}</span>
            {cols.map((c) => <span key={c.key} role="cell" className="rt-compare-cell" data-compare-cell={c.key}>{r.cell(c)}</span>)}
          </div>
        ))}
      </div>
      {anomalies.map((c) => c.read?.anomaly && <div key={c.key}><p className="mb-1 text-xs text-fg-subtle">{CONDITION_LABEL[c.key]}</p><EnforcementAnomalyNotice anomaly={c.read.anomaly} /></div>)}
    </div>
  )
}
