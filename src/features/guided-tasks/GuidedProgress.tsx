import { Check } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/cn'
import { GUIDED_STEPS, type GuidedStep } from '@/state/guidedStore'

/** Short labels for the progress bar. The full labels (GUIDED_STEPS) stay as the accessible names. */
const SHORT: Record<GuidedStep, string> = { choose: 'Task', review: 'Context', run: 'Run', decisions: 'Decisions', result: 'Result' }

/**
 * Where you are in the walkthrough. Finished steps can be revisited; later steps cannot be skipped to.
 * The bar fills as you go; colour is never the only signal (a check, the number and the text label).
 */
export function GuidedProgress({ current, onSelect }: { current: GuidedStep; onSelect: (step: GuidedStep) => void }) {
  const reduce = useReducedMotion()
  const index = GUIDED_STEPS.findIndex((s) => s.id === current)
  const total = GUIDED_STEPS.length
  const pct = (index / (total - 1)) * 100

  return (
    <nav aria-label="Guided task progress" className="gt-progress space-y-3" data-guided-progress data-step={current}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <p className="font-semibold text-fg">{GUIDED_STEPS[index]?.label}</p>
        <p className="tabular-nums text-fg-subtle">Step {index + 1} of {total}</p>
      </div>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
        <motion.div className="absolute inset-y-0 left-0 rounded-full bg-lavender" initial={false} animate={{ width: `${Math.max(pct, 4)}%` }} transition={reduce ? { duration: 0 } : { duration: 0.35, ease: 'easeOut' }} />
      </div>
      <ol className="grid grid-cols-5 gap-1.5">
        {GUIDED_STEPS.map((step, i) => {
          const done = i < index
          const active = i === index
          const body = (
            <>
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-full border text-xs font-semibold',
                  active && 'border-lavender bg-lavender text-midnight',
                  done && 'border-lavender/60 bg-lavender/[0.16] text-lavender',
                  !done && !active && 'border-line-strong bg-surface text-fg-subtle',
                )}
              >
                {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn('text-xs font-medium', active ? 'text-fg' : done ? 'text-fg-muted' : 'text-fg-subtle')}>{SHORT[step.id]}</span>
            </>
          )
          return (
            <li key={step.id} aria-current={active ? 'step' : undefined} className="min-w-0">
              {done ? (
                <button type="button" onClick={() => onSelect(step.id)} aria-label={`Go back to step ${i + 1}: ${step.label}`} className="flex w-full flex-col items-center gap-1 rounded-xl py-1 hover:bg-raised">
                  {body}
                </button>
              ) : (
                <div className="flex flex-col items-center gap-1 py-1">
                  {body}
                  <span className="sr-only">Step {i + 1}: {step.label}</span>
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** The permanent simulation boundary, shown once at the top. Not a result and not evidence. */
export function SimulationPill() {
  return (
    <p className="inline-flex items-center gap-2 rounded-full border border-peach/50 bg-peach/[0.14] px-3 py-1 text-xs font-medium text-peach" data-simulation-pill>
      <span className="size-1.5 rounded-full bg-peach" aria-hidden />
      Simulation only: no real agent runs and nothing is enforced
    </p>
  )
}
