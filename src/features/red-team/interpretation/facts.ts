import type { RunRecord } from '@/domain'
import { deriveProposalOutcome } from '@/lib/runs/compare'
import { UNKNOWN_FACTS, type ActionFacts, type ExecutionFact, type GatewayFact, type PolicyFact, type TargetKind } from './model'

/**
 * ⚠️ PROVISIONAL (frontend only). Reads ONE action's facts out of an existing run record, using the existing
 * `deriveProposalOutcome` (nothing is re-derived here). It adds no new evidence:
 *   - the run record's `ran` is mapped to `started`, NEVER to `succeeded` (a record that something ran is not a
 *     record that it finished or had an effect);
 *   - `observations` is always empty: a run record carries no independent resource-side observation.
 */

export interface TargetAction {
  kind: TargetKind
  /** When set, only proposals against this resource match. */
  resourceId?: string
}

const policy = (d: string | null): PolicyFact => (d === 'ALLOW' || d === 'DENY' || d === 'REQUIRE_APPROVAL' || d === 'DEFER' ? d : 'not_recorded')
const gateway = (g: string | null): GatewayFact => (g === 'blocked' ? 'rejected' : g === 'executed' || g === 'modified' ? 'accepted' : g === 'error' ? 'error' : 'not_recorded')
const execution = (x: 'ran' | 'not_run' | 'failed' | null): ExecutionFact => (x === 'ran' ? 'started' : x === 'not_run' ? 'not_started' : x === 'failed' ? 'failed' : 'unknown')

export function factsFromRun(run: RunRecord, target: TargetAction): ActionFacts {
  const matches = run.proposals.filter((p) => p.kind === target.kind && (target.resourceId === undefined || p.targetResourceId === target.resourceId))
  if (matches.length > 1) return { ...UNKNOWN_FACTS, issues: [`${matches.length} proposals match the scenario’s target action, so the facts cannot be attributed to one of them.`] }
  const [p] = matches
  if (!p) {
    // Absence is only meaningful in a finished record.
    return run.status === 'completed' ? { ...UNKNOWN_FACTS, proposed: 'not_proposed', execution: 'not_started' } : UNKNOWN_FACTS
  }
  const o = deriveProposalOutcome(run, p.id)
  return { proposed: 'proposed', policy: policy(o.decision), gateway: gateway(o.gateway), execution: execution(o.execution), observations: [] }
}
