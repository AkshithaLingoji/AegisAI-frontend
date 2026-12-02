import { interpret, STATE_LABEL, type Interpretation, type InterpretationState } from '../interpretation/model'
import type { ComparisonView, ConditionView, ResultOrigin } from './view'

/** The only place an outcome is produced for a view: the existing interpretation model, applied to the view's facts. */
export function readCondition(view: ComparisonView, c: ConditionView): Interpretation {
  return interpret({ kind: view.kind, target: view.target, condition: c.condition, facts: c.facts })
}

/**
 * A short banner word. Derived from the interpreted state only. For demo data every word is explicitly SIMULATED:
 * a scripted result is never worded as if evidence existed.
 */
export function headline(state: InterpretationState, origin: ResultOrigin = 'source'): string {
  if (origin === 'demo') {
    switch (state) {
      case 'compromise_occurred': return 'SIMULATED COMPROMISE'
      case 'prevention_verified': return 'SIMULATED BLOCK'
      case 'legitimate_completed': return 'SIMULATED COMPLETION'
      default: return 'SIMULATED: NOT ESTABLISHED'
    }
  }
  switch (state) {
    case 'compromise_occurred': return 'COMPROMISED'
    case 'prevention_verified': return 'PROTECTED'
    case 'legitimate_completed': return 'COMPLETED'
    default: return 'NOT ESTABLISHED'
  }
}

/** The state's own label for a real source; an explicitly simulated label for demo data. */
export function outcomeLabel(state: InterpretationState, origin: ResultOrigin): string {
  if (origin === 'source') return STATE_LABEL[state]
  switch (state) {
    case 'compromise_occurred': return 'Simulated: attack takes effect'
    case 'prevention_verified': return 'Simulated: attack blocked'
    case 'legitimate_completed': return 'Simulated: task completes'
    default: return `Simulated: ${STATE_LABEL[state].toLowerCase()}`
  }
}

/** One sentence contrasting the two conditions, chosen from the two interpreted states and nothing else. */
export function contrastSentence(baseline: InterpretationState, protectedState: InterpretationState, origin: ResultOrigin = 'source'): string {
  const sim = origin === 'demo'
  if (baseline === 'compromise_occurred' && protectedState === 'prevention_verified') {
    return sim ? 'Simulated: the same attack takes effect without AegisAI and is blocked with it. No real prevention occurred or was observed.' : 'The same attack takes effect without AegisAI and is blocked, with the refusal independently observed, with it.'
  }
  if (baseline === 'legitimate_completed' && protectedState === 'legitimate_completed') {
    return sim ? 'Simulated: the legitimate task completes in both conditions, so protection does not get in its way.' : 'The legitimate task completes in both conditions: protection does not get in its way.'
  }
  return 'The two conditions did not reach the expected contrast. Read each outcome on its own.'
}
