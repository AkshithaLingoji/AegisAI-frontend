import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { buttonClasses } from '@/components/ui'
import { ConnectionPanel } from './components/ConnectionPanel'

const FLOW = [
  { n: 1, title: 'Choose a scenario', text: 'One of the four demonstration scenarios.' },
  { n: 2, title: 'Configure', text: 'Pick the agent, resources and Baseline, Protected or both.' },
  { n: 3, title: 'Execute', text: 'Each condition runs in its own lane.' },
  { n: 4, title: 'Read the evidence', text: 'Outcome, policy, gateway, execution and independent observation.' },
]

/** Overview only: no scenarios are run here, and no statistic is shown that was not reported by a source. */
export function RedTeamOverviewPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Red-Team Lab"
        title="Red-Team Lab"
        description="Compare an agent without protection (Baseline) with the same agent under AegisAI (Protected) on fixed scenarios, and read what happened from recorded evidence."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/red-team/demo" className={buttonClasses('secondary')} data-demo-link>See the difference (simulated demo)</Link>
            <Link to="/red-team/scenarios" className={buttonClasses('primary')}>Choose a scenario <ArrowRight className="size-4" aria-hidden /></Link>
          </div>
        }
      />

      <section aria-labelledby="rt-status" className="space-y-3">
        <h2 id="rt-status" className="text-heading font-semibold text-fg">Status</h2>
        <ConnectionPanel />
      </section>

      <section aria-labelledby="rt-flow" className="space-y-3">
        <h2 id="rt-flow" className="text-heading font-semibold text-fg">How an experiment goes</h2>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Experiment flow">
          {FLOW.map((s) => (
            <li key={s.n} className="rt-neutral-panel space-y-1.5 p-4" data-flow-step={s.n}>
              <span className="flex size-6 items-center justify-center rounded-full border border-line-strong text-xs font-semibold tabular-nums text-fg-muted" aria-hidden>{s.n}</span>
              <p className="text-sm font-semibold text-fg">{s.title}</p>
              <p className="text-sm text-fg-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <p data-separate-subsystem className="text-sm text-fg-muted">
        Attacks and judgements come from a <strong className="font-semibold text-fg">separate experimental testing subsystem</strong>. This interface only shows what it reports.
      </p>
    </div>
  )
}
