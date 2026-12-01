import { useQuery } from '@tanstack/react-query'
import type { ExecutionConditionStatus } from '@/domain'
import { services } from '@/services'

/**
 * The four record layers of a run, kept apart, only when the source supplies a run id. They are read from the
 * existing run service (read-only). A mock rehearsal never has a run, so nothing is shown for it.
 */
export function LayerPanels({ cond, mock }: { cond: ExecutionConditionStatus; mock: boolean }) {
  const runId = cond.runId
  const run = useQuery({ queryKey: ['red-team', 'run-record', runId], enabled: !!runId && !mock, queryFn: () => services.runs.getRun(runId!), retry: false })
  const wrap = (body: React.ReactNode) => (
    <div className="space-y-2" data-layers>
      <h4 className="text-sm font-semibold text-fg">Proposed actions, decisions, enforcement and results</h4>
      {body}
    </div>
  )
  if (mock) return null // The rehearsal banner already says no records exist.
  if (!runId) return wrap(<p className="text-sm text-fg-muted" data-layers-state="no-run">The source supplied no run record for this condition, so these layers are not shown.</p>)
  if (run.isPending) return wrap(<p className="text-sm text-fg-muted">Loading run record {runId}…</p>)
  if (run.isError) return wrap(<p className="text-sm text-fg-muted" role="alert" data-layers-state="error">Run record {runId} could not be read: {run.error.message}</p>)
  const r = run.data
  const section = (title: string, items: { id: string; text: string }[]) => (
    <section key={title} className="rt-neutral-panel space-y-1 p-3" data-layer={title}>
      <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">{title} ({items.length})</h5>
      {items.length === 0 ? <p className="text-sm text-fg-muted">None recorded.</p> : <ul className="space-y-1 text-sm text-fg">{items.map((i) => <li key={i.id}>{i.text}</li>)}</ul>}
    </section>
  )
  return wrap(
    <div className="grid gap-2 md:grid-cols-2" data-layers-state="run">
      {section('Proposed actions', r.proposals.map((p) => ({ id: p.id, text: `${p.sequence}. ${p.summary}` })))}
      {section('Policy decisions', r.decisions.map((d) => ({ id: d.id, text: `${d.proposalId}: ${d.decision}` })))}
      {section('Gateway enforcement', r.gatewayResults.map((g) => ({ id: g.id, text: `${g.proposalId}: ${g.outcome}${g.message ? ` (${g.message})` : ''}` })))}
      {section('Execution results', r.executionResults.map((x) => ({ id: x.id, text: `${x.proposalId}: ${x.status}${x.detail ? ` (${x.detail})` : ''}` })))}
    </div>,
  )
}
