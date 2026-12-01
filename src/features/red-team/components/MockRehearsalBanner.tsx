import { FlaskConical } from 'lucide-react'
import { MOCK_REHEARSAL_FACTS } from '../execution/model'

/** The one place a mock rehearsal is explained. Lanes and panels below only say "Not evaluated". */
export function MockRehearsalBanner() {
  return (
    <div role="note" className="rt-mock-banner flex gap-3 text-sm leading-relaxed" data-mock-rehearsal>
      <FlaskConical className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="space-y-1.5">
        <p><strong>Mock rehearsal.</strong> A demonstration of the screens and lifecycle, not a test of anything.</p>
        <ul className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2" aria-label="What did not happen">
          {MOCK_REHEARSAL_FACTS.map((f) => <li key={f}>{f}</li>)}
        </ul>
      </div>
    </div>
  )
}
