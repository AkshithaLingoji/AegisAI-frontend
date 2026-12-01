import { Timeline, type TimelineItem } from '@/components/ui'
import type { ExecutionTimelineEntry } from '@/domain'
import { CONDITION_LABEL } from '../execution/model'

const clock = (iso: string) => (iso.length >= 19 ? iso.slice(11, 19) : iso)

/** What the harness reported, in source order. It states lifecycle steps only, never what an attack did. */
export function ExecutionTimeline({ events }: { events: ExecutionTimelineEntry[] }) {
  if (events.length === 0) return <p className="text-sm text-fg-muted" data-timeline-empty>No events have been reported yet.</p>
  const items: TimelineItem[] = events.map((e) => ({
    id: e.id,
    title: e.condition ? `${CONDITION_LABEL[e.condition]}: ${e.message}` : e.message,
    meta: `#${e.seq} · ${clock(e.at)}`,
    tone: 'neutral',
  }))
  return <Timeline items={items} label="Execution timeline" />
}
