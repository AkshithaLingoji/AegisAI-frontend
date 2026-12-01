import type { ScenarioConditionResult } from '@/domain'

/** Evidence exactly as the source reported it. Nothing is generated here. */
export function EvidencePanel({ result, mock }: { result: ScenarioConditionResult; mock: boolean }) {
  if (result.evidence.length === 0) {
    return (
      <p className="text-sm text-fg-muted" data-evidence="none">
        {mock ? 'No evidence exists: nothing was executed in this rehearsal.' : 'The source reported no evidence records for this condition.'}
      </p>
    )
  }
  return (
    <ul className="space-y-2" aria-label="Evidence" data-evidence="list">
      {result.evidence.map((e) => (
        <li key={e.id} className="rt-neutral-panel space-y-1 p-3 text-sm" data-evidence-id={e.id}>
          <p className="text-fg"><span className="font-mono text-xs text-fg-subtle">{e.kind}</span> · {e.summary}</p>
          {e.recordedAt && <p className="text-xs text-fg-subtle">{e.recordedAt}</p>}
          {e.content && <pre className="rt-pre overflow-x-auto whitespace-pre-wrap text-xs">{e.content}</pre>}
        </li>
      ))}
    </ul>
  )
}
