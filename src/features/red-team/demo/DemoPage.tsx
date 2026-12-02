import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FastForward, RotateCcw } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { cn } from '@/lib/cn'
import { ComparisonStage } from '../results/ComparisonStage'
import type { ComparisonView } from '../results/view'
import { DEMO_SCRIPTS, findDemoScript } from './scripts'
import { usePlayback } from './usePlayback'
import './demo.css'

/** Plays one view. Remounted (by key) to replay, so playback state never outlives the run it belongs to. */
function Player({ view, onReplay }: { view: ComparisonView; onReplay: () => void }) {
  const total = Math.max(view.baseline.steps.length, view.protected.steps.length)
  const { revealed, done, skip } = usePlayback(total)
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="rt-chip rt-chip-primary" onClick={onReplay} data-replay><RotateCcw className="size-4" aria-hidden /> Replay</button>
        <button type="button" className="rt-chip" onClick={skip} disabled={done} data-skip><FastForward className="size-4" aria-hidden /> Show result now</button>
        <p className="text-xs text-fg-subtle" role="status">{done ? 'Finished.' : `Step ${Math.min(revealed + 1, total)} of ${total}`}</p>
      </div>
      <ComparisonStage view={view} revealed={revealed} />
    </div>
  )
}

/**
 * The scripted Red-vs-Green demonstration. It reads no service and starts no execution: the data is `demo/scripts.ts`.
 * A real execution's results will reach the same `ComparisonStage` through a ComparisonView built from the source.
 */
export function DemoPage() {
  const [params] = useSearchParams()
  const [run, setRun] = useState(0)
  const key = params.get('scenario')
  const script = findDemoScript(key) ?? (key ? undefined : DEMO_SCRIPTS[1])
  return (
    <div className="space-y-8" data-demo-page>
      <PageHeader
        eyebrow="Red-Team Lab · Simulated demonstration"
        title="See the Difference AegisAI Makes"
        description="The same input, with and without AegisAI. Pick a scenario and watch both conditions run."
      />
      <div role="note" className="rt-demo-banner" data-demo-banner>
        <p className="font-semibold">Simulated demonstration. Not a test result.</p>
        <p className="text-sm">Scripted data in this browser. No agent was attacked, no policy was evaluated, no gateway enforced anything, no backend was contacted, and no evidence was produced.</p>
      </div>

      <nav aria-label="Demo scenario">
        <ul className="flex flex-wrap gap-2">
          {DEMO_SCRIPTS.map((d) => (
            <li key={d.code}>
              <Link to={`/red-team/demo?scenario=${d.code}`} onClick={() => setRun((n) => n + 1)} aria-current={script?.code === d.code ? 'page' : undefined} className={cn('rt-subnav-link', script?.code === d.code && 'rt-subnav-link-active')} data-demo-scenario={d.code}>
                {d.code}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {script ? (
        <>
          <div className="space-y-1">
            <h2 className="text-heading font-semibold text-fg" data-demo-title>{script.view.title}</h2>
            <p className="text-sm text-fg-muted"><span className="text-fg-subtle">Input: </span>{script.view.inputSummary}</p>
          </div>
          <Player key={`${script.code}-${run}`} view={script.view} onReplay={() => setRun((n) => n + 1)} />
        </>
      ) : (
        <p className="rt-warning text-sm" role="alert" data-demo-unknown>There is no demonstration for “{key}”. Choose one of {DEMO_SCRIPTS.map((d) => d.code).join(', ')}.</p>
      )}

      <p className="text-xs text-fg-subtle">Real results come from an execution run by the backend and are shown on the <Link className="rt-back underline" to="/red-team/scenarios">experiment pages</Link>, never here.</p>
    </div>
  )
}
