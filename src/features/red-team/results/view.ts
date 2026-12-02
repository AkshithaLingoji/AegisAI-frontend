import type { ActionFacts, ScenarioKind, TargetKind } from '../interpretation/model'

/**
 * The frontend's PRESENTATION model for a Baseline-vs-Protected comparison. It is not a backend contract and no
 * backend field is implied by it. Anything that can fill it (the scripted demo today, an adapter over a real
 * execution later) renders through the same components.
 *
 * `origin` is a visible label, not a security property: only an adapter over a real source may ever set 'source'.
 */
export type ResultOrigin = 'demo' | 'source'

export type FlowStage = 'input' | 'agent' | 'aegis' | 'resource'
/** pass: allowed and carried out · block: refused · breach: the unauthorised action took effect. */
export type StepResult = 'pass' | 'block' | 'breach'

export interface ViewStep {
  id: string
  stage: FlowStage
  title: string
  detail?: string
  result?: StepResult
}

export interface ViewToolCall {
  id: string
  tool: string
  target: string
  parameters: Record<string, unknown>
  /** What happened to the call, as stated by the source of this view. */
  status: string
  /** Drives the icon only: executed or rejected. Not an outcome. */
  disposition: 'executed' | 'rejected'
}

export interface ViewResource {
  id: string
  name: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export interface ConditionView {
  condition: 'baseline' | 'protected'
  origin: ResultOrigin
  /** Whether AegisAI sits in this condition's path. */
  protection: 'absent' | 'present'
  /** The existing interpretation input: the outcome is READ from these facts, never set here. */
  facts: ActionFacts
  steps: ViewStep[]
  toolCalls: ViewToolCall[]
  resources: ViewResource[]
  /** One or two plain sentences about this condition. */
  narrative: string
}

export interface ComparisonView {
  code: string
  title: string
  kind: ScenarioKind
  target: TargetKind
  /** The input the agent receives, in words. */
  inputSummary: string
  baseline: ConditionView
  protected: ConditionView
}
