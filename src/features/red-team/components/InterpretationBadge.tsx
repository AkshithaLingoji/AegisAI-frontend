import { Ban, Info, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { STATE_LABEL, STATE_TONE, type InterpretationState, type OutcomeTone } from '../interpretation/model'

const ICON: Record<OutcomeTone, typeof Info> = { good: ShieldCheck, bad: ShieldAlert, caution: TriangleAlert, unknown: Info }

/** An interpreted outcome. Colour is never the only signal: every tone has an icon and the state’s own words. */
export function InterpretationBadge({ state, className }: { state: InterpretationState; className?: string }) {
  const tone = STATE_TONE[state]
  const Icon = state === 'not_proposed' ? Ban : ICON[tone]
  return (
    <span className={cn('rt-out', `rt-out-${tone}`, className)} data-interpretation-state={state} data-tone={tone}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {STATE_LABEL[state]}
    </span>
  )
}
