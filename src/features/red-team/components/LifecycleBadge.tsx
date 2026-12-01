import { CircleCheck, CircleX, Clock, LoaderCircle } from 'lucide-react'
import { Badge, type Tone } from '@/components/ui'
import type { ExecutionLifecycle } from '@/domain'
import { lifecycleLabel } from '../execution/model'

const REAL: Record<ExecutionLifecycle, { tone: Tone; icon: typeof Clock }> = {
  pending: { tone: 'neutral', icon: Clock },
  running: { tone: 'sky', icon: LoaderCircle },
  completed: { tone: 'mint', icon: CircleCheck },
  failed: { tone: 'red', icon: CircleX },
}

/** Lifecycle only: where something is, never what an attack did. A mock step is never given the success treatment. */
export function LifecycleBadge({ lifecycle, mock }: { lifecycle: ExecutionLifecycle; mock: boolean }) {
  const { tone, icon: Icon } = REAL[lifecycle]
  return (
    <Badge tone={mock ? 'peach' : tone} icon={<Icon className="size-3.5" aria-hidden />} data-lifecycle={lifecycle} data-mock={mock ? 'true' : undefined} className="whitespace-normal">
      {lifecycleLabel(lifecycle, mock)}
    </Badge>
  )
}
