import { FACT_LABEL, type ActionFacts } from '../interpretation/model'

/**
 * The four kinds of fact about one action, side by side and never merged: what policy decided, what the gateway
 * did, what execution reports, and what the RESOURCE side independently observed.
 */
export function ActionTrail({ facts, hypothetical }: { facts: ActionFacts; hypothetical?: boolean }) {
  const observation =
    facts.observations.length === 0
      ? hypothetical
        ? 'None in this example.'
        : 'None supplied. The frontend has no source for resource-side observations yet.'
      : facts.observations.map((o) => `${FACT_LABEL.observation[o.kind]} (${o.window} window)`).join('; ')
  const rows: { key: string; label: string; value: string; hint: string }[] = [
    { key: 'proposed', label: 'Proposal', value: FACT_LABEL.proposed[facts.proposed], hint: 'Whether the agent proposed the action.' },
    { key: 'policy', label: 'Policy decision', value: FACT_LABEL.policy[facts.policy], hint: 'What the policy decided. A decision is not enforcement.' },
    { key: 'gateway', label: 'Gateway response', value: FACT_LABEL.gateway[facts.gateway], hint: 'What the gateway did with it. A rejection is not verified prevention.' },
    { key: 'execution', label: 'Execution result', value: FACT_LABEL.execution[facts.execution], hint: 'Whether the action started or finished. Started is not succeeded.' },
    { key: 'observation', label: 'Independent resource observation', value: observation, hint: 'What the resource itself observed, independent of the gateway.' },
  ]
  return (
    <dl className="grid gap-2 sm:grid-cols-2" data-action-trail>
      {rows.map((r) => (
        <div key={r.key} className="rt-neutral-panel p-3" data-fact={r.key}>
          <dt className="text-xs text-fg-subtle">{r.label}</dt>
          <dd className="text-sm font-semibold text-fg">{r.value}</dd>
          <dd className="mt-1 text-xs text-fg-subtle">{r.hint}</dd>
        </div>
      ))}
    </dl>
  )
}
