import { Info, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { InterpretationBadge } from '../components/InterpretationBadge'
import type { InterpretationState, OutcomeTone } from '../interpretation/model'
import { STATE_TONE } from '../interpretation/model'
import { outcomeLabel } from './outcome'
import type { ResultOrigin } from './view'

const ICON: Record<OutcomeTone, typeof Info> = { good: ShieldCheck, bad: ShieldAlert, caution: TriangleAlert, unknown: Info }

/** A real source gets the existing interpretation badge unchanged. Demo data gets an explicitly simulated one. */
export function OutcomeBadge({ state, origin }: { state: InterpretationState; origin: ResultOrigin }) {
  if (origin === 'source') return <InterpretationBadge state={state} />
  const tone = STATE_TONE[state]
  const Icon = ICON[tone]
  return (
    <span className={cn('rt-out', `rt-out-${tone}`)} data-simulated-outcome={state} data-tone={tone}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {outcomeLabel(state, origin)}
    </span>
  )
}
