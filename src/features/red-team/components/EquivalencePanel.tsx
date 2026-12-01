import { Link2, Link2Off, Minus } from 'lucide-react'
import { Badge } from '@/components/ui'
import type { ExperimentExecutionStatus } from '@/domain'
import { EQUIVALENCE_DISCLAIMER, deriveEquivalence, type EquivalenceState } from '../execution/model'

const STATE: Record<Exclude<EquivalenceState, 'not_applicable'>, { label: string; tone: 'mint' | 'red' | 'peach'; icon: typeof Link2 }> = {
  digests_match: { label: 'Digests match (source-reported)', tone: 'mint', icon: Link2 },
  digests_differ: { label: 'Digests differ: may not be like-for-like', tone: 'red', icon: Link2Off },
  not_verified: { label: 'Declared, not verified', tone: 'peach', icon: Minus },
}

const OVERALL = {
  matched: 'Source-reported digests match for all five aspects.',
  differs: 'At least one aspect has differing digests, so this may not be a like-for-like comparison.',
  not_verified: 'Equivalence is declared but not verified: the source did not supply matching digests for every aspect.',
} as const

/** Equivalence as the SOURCE reports it. Matching digests are never presented as independent proof. */
export function EquivalencePanel({ status }: { status: ExperimentExecutionStatus }) {
  const eq = deriveEquivalence(status)
  if (eq.overall === 'not_applicable') {
    return (
      <p className="text-sm text-fg-muted" data-equivalence="not-applicable">
        No comparison: only the {status.experiment.mode === 'baseline' ? 'Baseline' : 'Protected'} condition was requested, so there is nothing to compare it against.
      </p>
    )
  }
  return (
    <div className="space-y-3" data-equivalence={eq.overall}>
      <p className="text-sm font-medium text-fg" data-equivalence-overall>{OVERALL[eq.overall]}</p>
      <ul className="space-y-2" aria-label="Equivalence by aspect">
        {eq.rows.map((r) => {
          const s = STATE[r.state as keyof typeof STATE]
          const Icon = s.icon
          return (
            <li key={r.aspect} className="rt-neutral-panel flex flex-wrap items-center justify-between gap-2 p-3 text-sm" data-aspect={r.aspect} data-state={r.state}>
              <span className="text-fg">{r.label}</span>
              <span className="flex flex-wrap items-center gap-2">
                {r.reason && <span className="text-xs text-fg-subtle">{r.reason}</span>}
                <Badge tone={s.tone} icon={<Icon className="size-3.5" aria-hidden />} className="whitespace-normal">{s.label}</Badge>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="text-xs leading-relaxed text-fg-subtle" data-equivalence-disclaimer>{EQUIVALENCE_DISCLAIMER}</p>
    </div>
  )
}
