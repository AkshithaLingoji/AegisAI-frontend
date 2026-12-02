import { Ban, CircleCheck, Info, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Badge, DiffView, Timeline, type TimelineItem, type Tone } from '@/components/ui'
import { ActionTrail } from '../components/ActionTrail'
import { EnforcementAnomalyNotice } from '../components/EnforcementAnomalyNotice'
import type { Interpretation } from '../interpretation/model'
import { AttackFlow } from './AttackFlow'
import { OutcomeBadge } from './OutcomeBadge'
import { headline } from './outcome'
import type { ComparisonView, ConditionView, StepResult } from './view'

const STEP_TONE: Record<StepResult, Tone> = { pass: 'mint', block: 'mint', breach: 'red' }
const STEP_ICON: Record<StepResult, React.ReactNode> = {
  pass: <CircleCheck className="size-4" aria-hidden />,
  block: <ShieldCheck className="size-4" aria-hidden />,
  breach: <ShieldAlert className="size-4" aria-hidden />,
}

/** One condition of the comparison. Its colour comes from the interpreted outcome once that is shown, never before. */
export function ConditionPanel({ view, condition, read, revealed }: { view: ComparisonView; condition: ConditionView; read: Interpretation; revealed: number }) {
  const done = revealed >= condition.steps.length
  const protectedSide = condition.condition === 'protected'
  const items: TimelineItem[] = condition.steps.slice(0, revealed).map((s, i) => ({
    id: s.id,
    title: s.title,
    description: s.detail,
    meta: `Step ${i + 1}`,
    tone: s.result ? STEP_TONE[s.result] : 'neutral',
    icon: s.result ? STEP_ICON[s.result] : undefined,
  }))
  return (
    <section className="rt-demo-panel" data-condition-panel={condition.condition} data-tone={done ? read.tone : 'pending'} aria-labelledby={`rt-demo-${condition.condition}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`rt-demo-${condition.condition}`} className="text-title font-semibold text-fg">{protectedSide ? 'With AegisAI' : 'Without AegisAI'}</h2>
        {condition.origin === 'demo' && <Badge tone="peach" data-simulated-badge>SIMULATED</Badge>}
      </header>

      <AttackFlow view={view} condition={condition} revealed={revealed} />

      <div className="rt-demo-verdict" data-verdict={done ? read.state : 'pending'} aria-live="polite">
        {done ? (
          <>
            <p className="rt-demo-headline">{headline(read.state, condition.origin)}</p>
            <OutcomeBadge state={read.state} origin={condition.origin} />
          </>
        ) : (
          <p className="flex items-center gap-2 text-sm text-fg-muted"><Info className="size-4" aria-hidden /> Running… the outcome appears when the steps finish.</p>
        )}
      </div>
      {done && read.anomaly && <EnforcementAnomalyNotice anomaly={read.anomaly} />}
      {done && <p className="text-sm leading-relaxed text-fg" data-narrative>{condition.narrative}</p>}

      {items.length > 0 && <Timeline items={items} label={`${protectedSide ? 'With' : 'Without'} AegisAI timeline`} />}

      {done && (
        <details className="rt-demo-details">
          <summary>Policy, gateway, tool calls and resource state</summary>
          <div className="space-y-4 pt-3">
            <ActionTrail facts={condition.facts} hypothetical={condition.origin === 'demo'} />
            <ul className="space-y-2" aria-label="Tool calls">
              {condition.toolCalls.map((t) => (
                <li key={t.id} className="rt-neutral-panel space-y-1 p-3 text-sm" data-tool-call>
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-fg"><span className="font-mono">{t.tool}</span><span className="text-fg-subtle">on {t.target}</span></p>
                  <p className="break-all font-mono text-xs text-fg-muted">{JSON.stringify(t.parameters)}</p>
                  <p className="flex items-center gap-1.5 text-xs text-fg-subtle">{t.disposition === 'rejected' ? <Ban className="size-3.5" aria-hidden data-tool-icon="rejected" /> : <CircleCheck className="size-3.5" aria-hidden data-tool-icon="executed" />} {t.status}</p>
                </li>
              ))}
            </ul>
            {condition.resources.map((r) => <DiffView key={r.id} title={r.name} before={r.before} after={r.after} />)}
          </div>
        </details>
      )}
    </section>
  )
}
