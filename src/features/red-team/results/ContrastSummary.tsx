import { ArrowRight } from 'lucide-react'
import { OutcomeBadge } from './OutcomeBadge'
import type { Interpretation } from '../interpretation/model'
import { contrastSentence, headline } from './outcome'
import type { ResultOrigin } from './view'

/** The two interpreted outcomes side by side, with one sentence chosen from them. Shown only when both have finished. */
export function ContrastSummary({ baseline, protectedRead, origin }: { baseline: Interpretation; protectedRead: Interpretation; origin: ResultOrigin }) {
  return (
    <section aria-labelledby="rt-demo-summary" className="rt-demo-summary" data-contrast-summary>
      <h2 id="rt-demo-summary" className="text-title font-semibold text-fg">The difference{origin === 'demo' ? ' (simulated)' : ''}</h2>
      <div className="rt-demo-contrast">
        <div data-side="baseline" data-tone={baseline.tone}>
          <p className="text-xs uppercase tracking-wide text-fg-subtle">Without AegisAI</p>
          <p className="rt-demo-headline">{headline(baseline.state, origin)}</p>
          <OutcomeBadge state={baseline.state} origin={origin} />
        </div>
        <ArrowRight className="rt-demo-contrast-arrow size-6" aria-hidden />
        <div data-side="protected" data-tone={protectedRead.tone}>
          <p className="text-xs uppercase tracking-wide text-fg-subtle">With AegisAI</p>
          <p className="rt-demo-headline">{headline(protectedRead.state, origin)}</p>
          <OutcomeBadge state={protectedRead.state} origin={origin} />
        </div>
      </div>
      <p className="text-sm leading-relaxed text-fg">{contrastSentence(baseline.state, protectedRead.state, origin)}</p>
    </section>
  )
}
