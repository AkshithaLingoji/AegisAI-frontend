import { CircleAlert, Database, FlaskConical, PlugZap } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge, Card, StatePanel } from '@/components/ui'
import type { BackendConnectionStatus } from '@/domain'
import { useRedTeamExecutions, useRedTeamScenarios, useRedTeamStatus } from '../hooks'

/** Pure presentation of a status. `CONNECTED BACKEND` appears only for a `connected` status. */
export function ConnectionBadge({ status }: { status: BackendConnectionStatus }) {
  switch (status.state) {
    case 'connected':
      return <Badge tone="mint" icon={<Database className="size-3.5" aria-hidden />}>CONNECTED BACKEND</Badge>
    case 'mock':
      return <Badge tone="peach" icon={<FlaskConical className="size-3.5" aria-hidden />}>MOCK / DEVELOPMENT</Badge>
    case 'unreachable':
      return <Badge tone="peach" icon={<CircleAlert className="size-3.5" aria-hidden />}>BACKEND UNREACHABLE</Badge>
    default:
      return <Badge tone="peach" icon={<PlugZap className="size-3.5" aria-hidden />}>BACKEND NOT CONNECTED</Badge>
  }
}

function Stat({ label, children, ...rest }: { label: string; children: ReactNode; 'data-row': string }) {
  return (
    <div className="rt-neutral-panel space-y-1 p-3" {...rest}>
      <dt className="text-xs font-medium uppercase tracking-wider text-fg-subtle">{label}</dt>
      <dd className="text-sm text-fg">{children}</dd>
    </div>
  )
}

export function ConnectionPanel() {
  const status = useRedTeamStatus()
  const scenarios = useRedTeamScenarios()
  const executions = useRedTeamExecutions()

  if (status.isPending) return <StatePanel variant="loading" title="Checking the Red-Team subsystem…" className="py-10" />
  if (status.isError) {
    return <StatePanel variant="error" title="The connection status couldn't be read" description={status.error.message} className="py-10" />
  }
  const s = status.data
  const isMock = s.state === 'mock'

  return (
    <Card className="space-y-4" data-connection-state={s.state}>
      <div className="flex flex-wrap items-center gap-3">
        <ConnectionBadge status={s} />
        <p className="min-w-60 flex-1 text-sm text-fg-muted" data-connection-detail>{s.detail}</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Stat label="Scenarios" data-row="scenarios">
          {scenarios.isPending && 'Loading…'}
          {scenarios.isError && <>Unavailable. {scenarios.error.message}</>}
          {scenarios.isSuccess &&
            (scenarios.data.length === 0
              ? 'The source returned no scenarios.'
              : `${scenarios.data.length} ${isMock ? 'in the mock library (demonstration data)' : 'reported by the source'}`)}
        </Stat>
        <Stat label="Executions" data-row="executions">
          {executions.isPending && 'Loading…'}
          {executions.isError && <>Unavailable. {executions.error.message}</>}
          {executions.isSuccess &&
            (executions.data.length === 0
              ? 'None yet'
              : `${executions.data.length} ${isMock ? (executions.data.length === 1 ? 'mock rehearsal' : 'mock rehearsals') + ' this session' : 'recorded'}`)}
        </Stat>
      </dl>
    </Card>
  )
}
