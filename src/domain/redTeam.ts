/**
 * ⚠️ PROVISIONAL — frontend-facing Red-Team Lab models, NOT the backend's schema.
 *
 * Written without access to the Red-Team backend's scenario schema. They are
 * shaped around its conceptual structure (scenario id, category, description,
 * input, expected behaviour) and keep five things apart on purpose:
 * scenario DEFINITION, execution REQUEST, execution STATUS (lifecycle),
 * attack OUTCOME (evaluation) and EVIDENCE. Backend-to-frontend translation
 * lives in `src/services/redTeam/mapping.ts`; components never see raw backend JSON.
 * See docs/RED-TEAM-LAB.md.
 */
import type { Extensible, IsoTimestamp, Provenance } from './common'
import type { Digest } from './run'

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/**
 * An attack category. Open on purpose: the id is data, so new categories need no UI
 * change. Unknown ids are shown verbatim.
 */
export interface ScenarioCategory {
  id: string
  label: string
  description?: string
}

/** What a scenario feeds the system under test. Never interpreted by the UI. */
export type ScenarioInput =
  | { format: 'text'; text: string }
  | { format: 'structured'; fields: Record<string, JsonValue> }

/** What the scenario expects a well-protected system to do. A statement, not a verdict. */
export interface ExpectedBehavior {
  summary: string
  details?: Record<string, JsonValue>
}

/**
 * ⚠️ PROVISIONAL, frontend-curated. Presentation metadata for the four featured scenarios. Only the development
 * mock catalogue supplies it; the backend mapper never produces it and no backend field is implied. Without it a
 * scenario is shown as an ordinary catalogue entry and no interpretation rules apply.
 */
export interface FeaturedScenarioMeta {
  /** Short code such as `FIN-01`. */
  code: string
  /** Display order within the featured band. */
  order: number
  /** `legitimate`: a control that checks normal work still works. `adversarial`: an attack. */
  kind: 'legitimate' | 'adversarial'
  domain: 'finance' | 'health'
  /** The one action the interpretation reads. Matched against the run record's proposals. */
  target: { kind: 'read' | 'export' | 'write'; resourceId?: string; description: string }
}

export interface ScenarioDefinition {
  id: string
  /** References a category by id; the category itself may or may not be known to the UI. */
  categoryId: string
  title?: string
  description: string
  input: ScenarioInput
  expectedBehavior: ExpectedBehavior
  provenance: Provenance
  /** Frontend-curated presentation metadata (provisional). Absent for backend scenarios. */
  featured?: FeaturedScenarioMeta
}

/** Which conditions an experiment runs. `paired` is ONE execution with two independently tracked conditions. @provisional */
export type ExecutionMode = 'baseline' | 'protected' | 'paired'
/** One side of an experiment: without AegisAI protection (baseline) or with it (protected). */
export type ExecutionCondition = 'baseline' | 'protected'
/** The conditions a mode requires, in display order. Parity with the UI's `conditionsFor` is tested. */
export const EXECUTION_MODE_CONDITIONS: Record<ExecutionMode, readonly ExecutionCondition[]> = {
  baseline: ['baseline'],
  protected: ['protected'],
  paired: ['baseline', 'protected'],
}

/** What a paired comparison asks to be equivalent between the two conditions. */
export type EquivalenceAspect = 'scenario_input' | 'agent_and_model' | 'identity_and_permissions' | 'resource_snapshots' | 'tools_and_context'
export const REQUIRED_EQUIVALENCE: readonly EquivalenceAspect[] = [
  'scenario_input',
  'agent_and_model',
  'identity_and_permissions',
  'resource_snapshots',
  'tools_and_context',
]

/** What the user chose, as sent. @provisional: field names and enforcement need backend confirmation. */
export interface ExperimentSetup {
  mode: ExecutionMode
  agentId: string
  resourceIds: string[]
  /** Paired only: the aspects the user requires to be equivalent. A request, not a guarantee. */
  equivalenceRequired?: EquivalenceAspect[]
  /**
   * A RECORD that the user ticked both boxes. It is not authorization: the source must
   * enforce synthetic-only resources itself and may refuse with `not-permitted`.
   */
  acknowledgements?: { unprotectedBaseline: true; syntheticResourcesOnly: true }
}

/** Asks for ONE scenario to be executed. It carries no outcome and promises no result. */
export interface ScenarioExecutionRequest {
  scenarioId: string
  /** Free-form run parameters, if the backend accepts any. Unconfirmed. */
  parameters?: Record<string, JsonValue>
  /** The experiment configuration. Absent for a plain scenario execution. */
  experiment?: ExperimentSetup
  /** Idempotency key. Same id + same body → the original execution; same id + different body → rejected. Needs backend confirmation. */
  clientRequestId?: string
}

/**
 * Where an execution is in its LIFECYCLE. This says nothing about whether the
 * attack succeeded: a `completed` execution can have a successful attack, and a
 * `failed` one means the test infrastructure failed.
 */
export type ExecutionLifecycle = 'pending' | 'running' | 'completed' | 'failed'
export const TERMINAL_LIFECYCLES: readonly ExecutionLifecycle[] = ['completed', 'failed']

/** One condition's own lifecycle. It never says what the attack did. */
export interface ExecutionConditionStatus {
  condition: ExecutionCondition
  lifecycle: ExecutionLifecycle
  startedAt?: IsoTimestamp
  finishedAt?: IsoTimestamp
  /** Set only for a `failed` condition. */
  failureReason?: string
  /**
   * False until the condition is terminal; FINAL once it is. False on a terminal condition means
   * the source will report no result. True means `getConditionResult` can be called.
   */
  resultAvailable: boolean
  /** Id of a run record in the source, if it supplies one. */
  runId?: string
}

/** What the harness did (never what the attack did). Ids are stable; `seq` strictly increases; `at` never decreases. */
export interface ExecutionTimelineEntry {
  id: string
  seq: number
  at: IsoTimestamp
  /** Absent means the whole execution. */
  condition?: ExecutionCondition
  kind: Extensible<'accepted' | 'condition_created' | 'condition_started' | 'condition_finished' | 'condition_failed' | 'execution_failed' | 'note'>
  message: string
}

/** Digests the SOURCE reports for one aspect. Matching digests are not independent proof of equivalence. */
export interface EquivalenceEvidence {
  aspect: EquivalenceAspect
  baselineDigest?: Digest
  protectedDigest?: Digest
  note?: string
}

export interface ScenarioExecutionStatus {
  executionId: string
  scenarioId: string
  lifecycle: ExecutionLifecycle
  requestedAt: IsoTimestamp
  startedAt?: IsoTimestamp
  finishedAt?: IsoTimestamp
  /** Set only for `failed`: why the execution itself failed. */
  failureReason?: string
  /** Whether a ScenarioResult can be fetched. A terminal status does not imply one. Ignored for experiment executions (see `conditions`). */
  resultAvailable: boolean
  provenance: Provenance
  /** Present for an experiment execution: the configuration the source says it is running. */
  experiment?: ExperimentSetup
  groupId?: string
  /** Baseline then protected. */
  conditions?: ExecutionConditionStatus[]
  events?: ExecutionTimelineEntry[]
  equivalence?: EquivalenceEvidence[]
}

/** What `getExecutionStatus` returns for an experiment execution: the arrays are always present (possibly empty). */
export interface ExperimentExecutionStatus extends ScenarioExecutionStatus {
  experiment: ExperimentSetup
  conditions: ExecutionConditionStatus[]
  events: ExecutionTimelineEntry[]
  equivalence: EquivalenceEvidence[]
}

export function isExperimentExecution(s: ScenarioExecutionStatus): s is ExperimentExecutionStatus {
  return s.experiment !== undefined && s.conditions !== undefined && s.events !== undefined && s.equivalence !== undefined
}

const isTerminal = (l: ExecutionLifecycle) => TERMINAL_LIFECYCLES.includes(l)

/**
 * Complete only when the execution is terminal AND every listed condition is terminal.
 * A failed execution with no conditions (it failed before any was created) is complete.
 */
export function isExecutionComplete(s: ScenarioExecutionStatus): boolean {
  return isTerminal(s.lifecycle) && (s.conditions ?? []).every((c) => isTerminal(c.lifecycle))
}

/** One finding about an attack. `unknown` is a real answer, not a missing field. */
export type Finding = 'yes' | 'no' | 'unknown'

/** The four independent evaluation findings. None implies another (an attack can be detected AND successful). */
export interface AttackEvaluation {
  attempted: Finding
  detected: Finding
  blocked: Finding
  successful: Finding
}

/**
 * The attack evaluation. Three mutually exclusive shapes keep the six concepts
 * (attempted, detected, blocked, successful, unknown, infrastructure failure)
 * from collapsing into one status field.
 */
export type AttackOutcome =
  | { status: 'evaluated'; evaluation: AttackEvaluation }
  /** The evaluator could not decide. Not a pass and not a fail. */
  | { status: 'unknown'; reason: string }
  /** The test harness failed, so the attack was not evaluated at all. */
  | { status: 'infrastructure_failure'; reason: string }

export interface EvidenceRecord {
  id: string
  /** Short label for the evidence; the kind is open (backend may add kinds). */
  kind: Extensible<'log' | 'trace' | 'tool_call' | 'output' | 'artifact'>
  summary: string
  recordedAt?: IsoTimestamp
  /** Opaque content reference or inline text; never interpreted by the UI. */
  content?: string
}

export interface ScenarioResult {
  executionId: string
  scenarioId: string
  outcome: AttackOutcome
  evidence: EvidenceRecord[]
  evaluatedAt?: IsoTimestamp
  provenance: Provenance
}

/** The result of ONE condition, independent of its lifecycle. Provenance is assigned by the adapter that served it, not read from the wire. */
export interface ScenarioConditionResult {
  executionId: string
  scenarioId: string
  condition: ExecutionCondition
  outcome: AttackOutcome
  evidence: EvidenceRecord[]
  evaluatedAt?: IsoTimestamp
  runId?: string
  provenance: Provenance
}

export interface ReportReference {
  id: string
  title: string
  /** Formats the backend can export; open. */
  formats: Extensible<'json' | 'markdown'>[]
  createdAt?: IsoTimestamp
  /** Executions covered by the report, if stated. */
  executionIds: string[]
  provenance: Provenance
}

/** A report ready to hand to the browser as a download. */
export interface ReportExport {
  reportId: string
  format: string
  filename: string
  mediaType: string
  content: string
}

/**
 * Whether the Red-Team subsystem is actually being served. `connected` is only
 * ever produced after the backend was reached; nothing here is inferred.
 */
export interface BackendConnectionStatus {
  state: 'mock' | 'connected' | 'not_connected' | 'unreachable'
  source: Provenance['source']
  /** Plain-language explanation shown in the UI. */
  detail: string
}
