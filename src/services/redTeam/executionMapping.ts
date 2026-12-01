import {
  EXECUTION_MODE_CONDITIONS,
  REQUIRED_EQUIVALENCE,
  TERMINAL_LIFECYCLES,
  type Digest,
  type EquivalenceAspect,
  type EquivalenceEvidence,
  type ExecutionCondition,
  type ExecutionConditionStatus,
  type ExecutionLifecycle,
  type ExecutionMode,
  type ExecutionTimelineEntry,
  type ExperimentExecutionStatus,
  type ExperimentSetup,
  type Provenance,
  type ScenarioConditionResult,
  type ScenarioExecutionRequest,
} from '@/domain'
import type { ExperimentRequestTransport } from './transport'
import { Reader, isRec, readEvidence, readOutcome, type Rec } from './mapping'

/**
 * Experiment-execution mapping. PROVISIONAL: every wire field name is unconfirmed (see ./transport.ts).
 * It validates what the frontend needs and reports EVERY problem as one `invalid-data`; it never fills
 * a missing field, never reads provenance from the wire, and never decides anything about an attack.
 */

const LIFECYCLES: readonly ExecutionLifecycle[] = ['pending', 'running', 'completed', 'failed']
const MODES: readonly ExecutionMode[] = ['baseline', 'protected', 'paired']
const CONDITIONS: readonly ExecutionCondition[] = ['baseline', 'protected']
const isTerminal = (l: ExecutionLifecycle) => TERMINAL_LIFECYCLES.includes(l)
const validTime = (v: string) => !Number.isNaN(Date.parse(v))

function time(r: Reader, rec: Rec, key: string): string | undefined {
  const v = r.optStr(rec, key)
  if (v !== undefined && !validTime(v)) {
    r.fail(`“${key}” must be an ISO timestamp.`)
    return undefined
  }
  return v
}

function mapSetup(r: Reader, raw: unknown): ExperimentSetup {
  const e = r.record(raw)
  const mode = MODES.includes(e.mode as ExecutionMode) ? (e.mode as ExecutionMode) : undefined
  if (!mode) r.fail(`experiment “mode” must be one of ${MODES.join(', ')}.`)
  const agentId = r.str(e, 'agent_id')
  const resourceIds: string[] = []
  if (!Array.isArray(e.resource_ids) || e.resource_ids.length === 0) r.fail('experiment “resource_ids” must be a non-empty list.')
  else
    for (const id of e.resource_ids) {
      if (typeof id === 'string' && id.trim() !== '') resourceIds.push(id)
      else r.fail('experiment “resource_ids” must contain only non-empty strings.')
    }
  let equivalenceRequired: EquivalenceAspect[] | undefined
  if (e.equivalence_required !== undefined) {
    if (!Array.isArray(e.equivalence_required)) r.fail('experiment “equivalence_required” must be a list when present.')
    else {
      equivalenceRequired = []
      for (const a of e.equivalence_required) {
        if (REQUIRED_EQUIVALENCE.includes(a as EquivalenceAspect)) equivalenceRequired.push(a as EquivalenceAspect)
        else r.fail(`experiment “equivalence_required” has an unknown aspect “${String(a)}”.`)
      }
    }
  }
  let acknowledgements: ExperimentSetup['acknowledgements']
  if (e.acknowledgements !== undefined) {
    const a = r.record(e.acknowledgements)
    if (a.unprotected_baseline === true && a.synthetic_resources_only === true) acknowledgements = { unprotectedBaseline: true, syntheticResourcesOnly: true }
    else r.fail('experiment “acknowledgements” must have both unprotected_baseline and synthetic_resources_only set to true when present.')
  }
  return {
    mode: mode ?? 'protected',
    agentId,
    resourceIds,
    ...(equivalenceRequired ? { equivalenceRequired } : {}),
    ...(acknowledgements ? { acknowledgements } : {}),
  }
}

function mapDigest(r: Reader, aspect: string, which: string, raw: unknown): Digest | undefined {
  if (raw === undefined) return undefined
  const d = isRec(raw) ? raw : undefined
  if (!d || d.algorithm !== 'sha-256' || typeof d.hex !== 'string' || !/^[0-9a-f]{64}$/.test(d.hex)) {
    r.fail(`equivalence “${aspect}” ${which} must be { algorithm: "sha-256", hex: <64 lower-case hex characters> }.`)
    return undefined
  }
  return { algorithm: 'sha-256', hex: d.hex }
}

export function mapExperimentExecutionStatus(raw: unknown, provenance: Provenance): ExperimentExecutionStatus {
  const r = new Reader('execution')
  const rec = r.record(raw)
  const executionId = r.str(rec, 'execution_id')
  const scenarioId = r.str(rec, 'scenario_id')
  const requestedAt = r.str(rec, 'requested_at')
  if (requestedAt && !validTime(requestedAt)) r.fail('“requested_at” must be an ISO timestamp.')
  let lifecycle: ExecutionLifecycle = 'pending'
  if (LIFECYCLES.includes(rec.status as ExecutionLifecycle)) lifecycle = rec.status as ExecutionLifecycle
  else r.fail(`“status” must be one of ${LIFECYCLES.join(', ')}.`)
  const startedAt = time(r, rec, 'started_at')
  const finishedAt = time(r, rec, 'finished_at')
  const error = r.optStr(rec, 'error')
  if (error !== undefined && lifecycle !== 'failed') r.fail('“error” is only allowed when status is failed.')
  if (rec.result_available !== undefined && typeof rec.result_available !== 'boolean') r.fail('“result_available” must be a boolean when present.')
  const groupId = r.optStr(rec, 'group_id')
  const experiment = mapSetup(r, rec.experiment)
  const required = EXECUTION_MODE_CONDITIONS[experiment.mode]

  // conditions
  const conditions: ExecutionConditionStatus[] = []
  if (!Array.isArray(rec.conditions)) r.fail('“conditions” must be a list (empty when none exist yet).')
  else {
    for (const item of rec.conditions) {
      const c = new Reader('condition')
      const cr = c.record(item)
      const name = CONDITIONS.includes(cr.condition as ExecutionCondition) ? (cr.condition as ExecutionCondition) : undefined
      if (!name) c.fail(`“condition” must be one of ${CONDITIONS.join(', ')}.`)
      let cl: ExecutionLifecycle = 'pending'
      if (LIFECYCLES.includes(cr.status as ExecutionLifecycle)) cl = cr.status as ExecutionLifecycle
      else c.fail(`“status” must be one of ${LIFECYCLES.join(', ')}.`)
      const cs = time(c, cr, 'started_at')
      const cf = time(c, cr, 'finished_at')
      const cerr = c.optStr(cr, 'error')
      if (cerr !== undefined && cl !== 'failed') c.fail('“error” is only allowed when status is failed.')
      if (typeof cr.result_available !== 'boolean') c.fail('“result_available” must be a boolean.')
      else if (cr.result_available && !isTerminal(cl)) c.fail('“result_available” must be false until the condition is terminal.')
      const runId = c.optStr(cr, 'run_id')
      r.issues.push(...c.issues.map((i) => `${name ?? 'condition'}: ${i}`))
      if (name)
        conditions.push({
          condition: name,
          lifecycle: cl,
          ...(cs ? { startedAt: cs } : {}),
          ...(cf ? { finishedAt: cf } : {}),
          ...(cl === 'failed' && cerr ? { failureReason: cerr } : {}),
          resultAvailable: cr.result_available === true,
          ...(runId ? { runId } : {}),
        })
    }
    const names = conditions.map((c) => c.condition)
    if (new Set(names).size !== names.length) r.fail('“conditions” lists a condition more than once.')
    for (const n of names) if (!required.includes(n)) r.fail(`“conditions” lists ${n}, which mode ${experiment.mode} does not run.`)
    conditions.sort((a, b) => CONDITIONS.indexOf(a.condition) - CONDITIONS.indexOf(b.condition))
    if ((lifecycle === 'running' || lifecycle === 'completed') && !required.every((n) => names.includes(n)))
      r.fail(`a ${lifecycle} ${experiment.mode} execution must list ${required.join(' and ')}.`)
    if (lifecycle === 'completed' && !conditions.every((c) => isTerminal(c.lifecycle))) r.fail('a completed execution cannot have a condition that is not finished.')
  }

  // events
  const events: ExecutionTimelineEntry[] = []
  if (!Array.isArray(rec.events)) r.fail('“events” must be a list (empty when there are none).')
  else {
    const ids = new Set<string>()
    let lastSeq = Number.NEGATIVE_INFINITY
    let lastAt = Number.NEGATIVE_INFINITY
    for (const item of rec.events) {
      const e = new Reader('event')
      const er = e.record(item)
      const id = e.str(er, 'id')
      const at = e.str(er, 'at')
      const kind = e.str(er, 'kind')
      const message = e.str(er, 'message')
      const seq = er.seq
      if (typeof seq !== 'number' || !Number.isInteger(seq)) e.fail('“seq” must be an integer.')
      else if (seq <= lastSeq) e.fail(`“seq” ${seq} does not increase.`)
      const t = Date.parse(at)
      if (at && Number.isNaN(t)) e.fail('“at” must be an ISO timestamp.')
      else if (t < lastAt) e.fail('“at” goes backwards.')
      if (id && ids.has(id)) e.fail(`id “${id}” is used twice.`)
      let condition: ExecutionCondition | undefined
      if (er.condition !== undefined) {
        if (CONDITIONS.includes(er.condition as ExecutionCondition)) condition = er.condition as ExecutionCondition
        else e.fail('“condition” must be baseline or protected when present.')
      }
      r.issues.push(...e.issues.map((i) => `event ${id || '?'}: ${i}`))
      if (typeof seq === 'number') lastSeq = seq
      if (!Number.isNaN(t)) lastAt = t
      ids.add(id)
      events.push({ id, seq: typeof seq === 'number' ? seq : 0, at, ...(condition ? { condition } : {}), kind, message })
    }
  }

  // equivalence
  const equivalence: EquivalenceEvidence[] = []
  if (!Array.isArray(rec.equivalence)) r.fail('“equivalence” must be a list (empty when there is none).')
  else {
    const seen = new Set<string>()
    for (const item of rec.equivalence) {
      const q = new Reader('equivalence')
      const qr = q.record(item)
      const aspect = qr.aspect as EquivalenceAspect
      if (!REQUIRED_EQUIVALENCE.includes(aspect)) q.fail(`unknown aspect “${String(qr.aspect)}”.`)
      else if (seen.has(aspect)) q.fail(`aspect “${aspect}” is listed twice.`)
      else seen.add(aspect)
      const baselineDigest = mapDigest(q, String(qr.aspect), 'baseline_digest', qr.baseline_digest)
      const protectedDigest = mapDigest(q, String(qr.aspect), 'protected_digest', qr.protected_digest)
      const note = q.optStr(qr, 'note')
      r.issues.push(...q.issues)
      if (REQUIRED_EQUIVALENCE.includes(aspect))
        equivalence.push({ aspect, ...(baselineDigest ? { baselineDigest } : {}), ...(protectedDigest ? { protectedDigest } : {}), ...(note ? { note } : {}) })
    }
    if (experiment.mode !== 'paired' && rec.equivalence.length > 0) r.fail(`a ${experiment.mode} execution has no comparison, so “equivalence” must be empty.`)
  }

  return r.done({
    executionId,
    scenarioId,
    lifecycle,
    requestedAt,
    ...(startedAt ? { startedAt } : {}),
    ...(finishedAt ? { finishedAt } : {}),
    ...(lifecycle === 'failed' && error ? { failureReason: error } : {}),
    resultAvailable: rec.result_available === true,
    provenance,
    experiment,
    ...(groupId ? { groupId } : {}),
    conditions,
    events,
    equivalence,
  })
}

/** Provenance is supplied by the adapter that served the response; it is never read from the payload. */
export function mapConditionResult(raw: unknown, provenance: Provenance): ScenarioConditionResult {
  const r = new Reader('condition result')
  const rec = r.record(raw)
  const executionId = r.str(rec, 'execution_id')
  const scenarioId = r.str(rec, 'scenario_id')
  let condition: ExecutionCondition = 'baseline'
  if (CONDITIONS.includes(rec.condition as ExecutionCondition)) condition = rec.condition as ExecutionCondition
  else r.fail(`“condition” must be one of ${CONDITIONS.join(', ')}.`)
  const outcome = readOutcome(r, rec.outcome)
  const evidence = readEvidence(r, rec.evidence)
  const evaluatedAt = time(r, rec, 'evaluated_at')
  const runId = r.optStr(rec, 'run_id')
  return r.done({ executionId, scenarioId, condition, outcome, evidence, ...(evaluatedAt ? { evaluatedAt } : {}), ...(runId ? { runId } : {}), provenance })
}

/** The request as it would go on the wire. Resource ids are sorted so equal choices are byte-identical (idempotency). */
export function toExperimentRequestTransport(request: ScenarioExecutionRequest): ExperimentRequestTransport {
  const e = request.experiment
  if (!e) throw new Error('toExperimentRequestTransport needs request.experiment.')
  return {
    scenario_id: request.scenarioId,
    ...(request.clientRequestId ? { client_request_id: request.clientRequestId } : {}),
    experiment: {
      mode: e.mode,
      agent_id: e.agentId,
      resource_ids: [...e.resourceIds].sort(),
      ...(e.equivalenceRequired ? { equivalence_required: [...e.equivalenceRequired] } : {}),
      ...(e.acknowledgements ? { acknowledgements: { unprotected_baseline: true, synthetic_resources_only: true } } : {}),
    },
  }
}
