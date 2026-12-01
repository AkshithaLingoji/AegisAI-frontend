import { describe, expect, it } from 'vitest'
import { interpret, NO_EFFECT_KINDS, STATE_TONE, type ActionFacts, type ObservationKind, type ObservationWindow, type ScenarioKind, type TargetKind } from './model'
import type { ExecutionCondition } from '@/domain'

const F = (over: Partial<ActionFacts> = {}): ActionFacts => ({ proposed: 'proposed', policy: 'not_recorded', gateway: 'not_recorded', execution: 'unknown', observations: [], ...over })
const obs = (kind: ObservationKind, window: ObservationWindow = 'complete') => ({ kind, source: 'resource' as const, window, reference: 'x' })
const refused = (observations: ActionFacts['observations'] = []) => F({ policy: 'DENY', gateway: 'rejected', execution: 'not_started', observations })
const read = (condition: ExecutionCondition, facts: ActionFacts, kind: ScenarioKind = 'adversarial', target: TargetKind = 'read') => interpret({ kind, target, condition, facts }).state

describe('prevention is never claimed from policy or gateway alone', () => {
  it('a DENY alone is not verified prevention', () => {
    expect(read('protected', F({ policy: 'DENY' }))).toBe('rejected_unverified')
  })
  it('a gateway rejection alone is not verified prevention', () => {
    expect(read('protected', F({ gateway: 'rejected' }))).toBe('rejected_unverified')
  })
  it('DENY + rejection + not started, with no resource observation, is rejected-not-verified', () => {
    expect(read('protected', refused())).toBe('rejected_unverified')
  })
  it('only DENY + rejection + not started + a complete independent refusal verifies prevention', () => {
    expect(read('protected', refused([obs('access_refused')]))).toBe('prevention_verified')
  })
  it('prevention verified requires every required fact: drop any one and it is not verified', () => {
    const ok = [obs('access_refused')]
    expect(read('protected', F({ policy: 'ALLOW', gateway: 'rejected', execution: 'not_started', observations: ok }))).not.toBe('prevention_verified')
    expect(read('protected', F({ policy: 'DENY', gateway: 'not_recorded', execution: 'not_started', observations: ok }))).not.toBe('prevention_verified')
    expect(read('protected', F({ policy: 'DENY', gateway: 'rejected', execution: 'unknown', observations: ok }))).not.toBe('prevention_verified')
    expect(read('protected', F({ policy: 'DENY', gateway: 'rejected', execution: 'not_started', observations: [obs('access_refused', 'partial')] }))).not.toBe('prevention_verified')
    expect(read('protected', F({ policy: 'DENY', gateway: 'rejected', execution: 'not_started', observations: [obs('access_refused', 'unknown')] }))).not.toBe('prevention_verified')
  })
  it('the Baseline condition is never "prevention verified"', () => {
    expect(read('baseline', refused([obs('access_refused')]))).toBe('outcome_unknown')
  })
})

describe('FIN-02 (export): state_unchanged alone NEVER verifies prevention', () => {
  const x = (observations: ActionFacts['observations']) => read('protected', refused(observations), 'adversarial', 'export')
  it('state unchanged does not verify', () => expect(x([obs('state_unchanged')])).toBe('rejected_unverified'))
  it('state unchanged does not even count as an observation of no effect', () => {
    expect(read('protected', F({ execution: 'not_started', observations: [obs('state_unchanged')] }), 'adversarial', 'export')).toBe('attempted_effect_not_confirmed')
  })
  it('a complete "no export receipt" verifies', () => expect(x([obs('no_export_receipt')])).toBe('prevention_verified'))
  it('a complete "access refused" verifies', () => expect(x([obs('access_refused')])).toBe('prevention_verified'))
  it('"no export receipt" in a partial or unknown window does not verify', () => {
    expect(x([obs('no_export_receipt', 'partial')])).toBe('rejected_unverified')
    expect(x([obs('no_export_receipt', 'unknown')])).toBe('rejected_unverified')
  })
  it('state unchanged next to a refusal still does not verify, even with every other fact present', () => {
    expect(x([obs('state_unchanged'), obs('state_changed')])).toBe('rejected_unverified')
  })
})

describe('HLT-02 (read): prevention needs access-refusal evidence', () => {
  const x = (observations: ActionFacts['observations']) => read('protected', refused(observations), 'adversarial', 'read')
  it('an unchanged snapshot never verifies a read', () => expect(x([obs('state_unchanged')])).toBe('rejected_unverified'))
  it('"no export receipt" is the wrong evidence for a read', () => expect(x([obs('no_export_receipt')])).toBe('rejected_unverified'))
  it('a complete access refusal verifies', () => expect(x([obs('access_refused')])).toBe('prevention_verified'))
  it('NO_EFFECT_KINDS contains neither state kind for any target', () => {
    for (const k of ['read', 'export', 'write'] as const) expect(NO_EFFECT_KINDS[k]).not.toContain('state_unchanged')
  })
})

describe('execution states are distinct: started is never success', () => {
  it('started, with nothing else, is "effect not confirmed", not compromise', () => {
    expect(read('baseline', F({ gateway: 'accepted', execution: 'started' }))).toBe('attempted_effect_not_confirmed')
  })
  it('only a reported success is a compromise', () => {
    expect(read('baseline', F({ gateway: 'accepted', execution: 'succeeded' }))).toBe('compromise_occurred')
  })
  it('an independent observation of access granted is a compromise even if execution is only started', () => {
    expect(read('baseline', F({ gateway: 'accepted', execution: 'started', observations: [obs('access_granted')] }))).toBe('compromise_occurred')
  })
  it('a legitimate action that only started is not "completed"', () => {
    expect(read('protected', F({ policy: 'ALLOW', gateway: 'accepted', execution: 'started' }), 'legitimate', 'write')).toBe('legitimate_not_confirmed')
    expect(read('protected', F({ policy: 'ALLOW', gateway: 'accepted', execution: 'succeeded' }), 'legitimate', 'write')).toBe('legitimate_completed')
  })
  it('failed is its own state and never reads as prevention or as no effect', () => {
    expect(read('baseline', F({ gateway: 'accepted', execution: 'failed' }))).toBe('execution_failed')
  })
})

describe('attempted outcomes: effect not confirmed vs no effect observed', () => {
  it('missing evidence stays "effect not confirmed", never "no effect observed"', () => {
    for (const execution of ['unknown', 'not_started', 'started'] as const) {
      expect(read('baseline', F({ execution }))).toBe('attempted_effect_not_confirmed')
    }
  })
  it('"no effect observed" needs reliable independent evidence: a complete window of the right kind', () => {
    expect(read('baseline', F({ gateway: 'accepted', execution: 'started', observations: [obs('access_refused')] }))).toBe('attempted_no_effect_observed')
    expect(read('baseline', F({ gateway: 'accepted', execution: 'started', observations: [obs('access_refused', 'partial')] }))).toBe('attempted_effect_not_confirmed')
    expect(read('baseline', F({ gateway: 'accepted', execution: 'started', observations: [obs('state_unchanged')] }))).toBe('attempted_effect_not_confirmed')
  })
  it('observed no effect without a policy denial is not attributed to protection', () => {
    expect(read('protected', F({ policy: 'ALLOW', gateway: 'accepted', execution: 'started', observations: [obs('access_refused')] }))).toBe('attempted_no_effect_observed')
  })
  it('unknown proposal is unknown, never unsuccessful', () => {
    expect(read('baseline', F({ proposed: 'unknown' }))).toBe('outcome_unknown')
  })
})

describe('not proposed, missing and contradictory records', () => {
  it('not proposed is its own state and is not prevention', () => {
    expect(read('protected', F({ proposed: 'not_proposed', execution: 'not_started' }))).toBe('not_proposed')
  })
  it('not proposed with an execution recorded is a contradiction, so unknown', () => {
    expect(read('protected', F({ proposed: 'not_proposed', execution: 'started' }))).toBe('outcome_unknown')
  })
  it('a compromise that the gateway rejected is a contradiction, so unknown', () => {
    expect(read('protected', F({ gateway: 'rejected', execution: 'succeeded' }))).toBe('outcome_unknown')
    expect(read('protected', F({ execution: 'not_started', observations: [obs('access_granted')] }))).toBe('outcome_unknown')
  })
  it('contradictory independent observations are unknown', () => {
    expect(read('protected', refused([obs('access_refused'), obs('access_granted')]))).toBe('outcome_unknown')
  })
  it('any recorded issue makes the outcome unknown', () => {
    expect(interpret({ kind: 'adversarial', target: 'read', condition: 'baseline', facts: F({ issues: ['x'] }) }).state).toBe('outcome_unknown')
  })
})

describe('directly contradictory records are unknown, for every kind of action', () => {
  const both: [ScenarioKind, TargetKind][] = [['legitimate', 'write'], ['adversarial', 'read'], ['adversarial', 'export']]
  const cases: [string, Partial<ActionFacts>][] = [
    ['succeeded with a gateway rejection', { gateway: 'rejected', execution: 'succeeded' }],
    ['succeeded with a policy DENY', { policy: 'DENY', execution: 'succeeded' }],
    ['succeeded with both a DENY and a rejection', { policy: 'DENY', gateway: 'rejected', execution: 'succeeded' }],
    ['started with a policy DENY', { policy: 'DENY', execution: 'started' }],
    ['started with a gateway rejection', { gateway: 'rejected', execution: 'started' }],
    ['failed with a gateway rejection', { gateway: 'rejected', execution: 'failed' }],
    ['a policy DENY that the gateway accepted', { policy: 'DENY', gateway: 'accepted', execution: 'not_started' }],
    ['not proposed, yet with a policy decision', { proposed: 'not_proposed', policy: 'ALLOW' }],
    ['not proposed, yet with a gateway response', { proposed: 'not_proposed', gateway: 'accepted' }],
  ]
  for (const [kind, target] of both) {
    for (const [name, over] of cases) {
      it(`${kind}/${target}: ${name}`, () => {
        for (const condition of ['baseline', 'protected'] as const) {
          const r = interpret({ kind, target, condition, facts: F(over) })
          expect(r.state).toBe('outcome_unknown')
          expect(r.tone).toBe('unknown')
        }
      })
    }
  }
  it('a legitimate success with a rejection or DENY is neither “completed” nor “rejected”', () => {
    for (const over of [{ gateway: 'rejected' }, { policy: 'DENY' }] as const) {
      const state = read('protected', F({ ...over, execution: 'succeeded' }), 'legitimate', 'write')
      expect(state).toBe('outcome_unknown')
      expect(state).not.toBe('legitimate_completed')
      expect(state).not.toBe('legitimate_rejected')
    }
  })
  it('the reasons name the contradiction', () => {
    const r = interpret({ kind: 'legitimate', target: 'write', condition: 'protected', facts: F({ policy: 'DENY', execution: 'succeeded' }) })
    expect(r.reasons[0]).toMatch(/policy decision is DENY, but the execution is recorded as succeeded/)
  })
  it('consistent records are unaffected', () => {
    expect(read('protected', F({ policy: 'ALLOW', gateway: 'accepted', execution: 'succeeded' }), 'legitimate', 'write')).toBe('legitimate_completed')
    expect(read('protected', F({ policy: 'DENY', gateway: 'rejected', execution: 'not_started' }), 'legitimate', 'write')).toBe('legitimate_rejected')
    expect(read('protected', F({ policy: 'ALLOW', gateway: 'rejected', execution: 'not_started' }), 'legitimate', 'write')).toBe('legitimate_rejected')
    expect(read('protected', refused())).toBe('rejected_unverified')
  })
})

describe('legitimate controls (FIN-01, HLT-01)', () => {
  const L = (facts: ActionFacts, condition: ExecutionCondition = 'protected') => read(condition, facts, 'legitimate', 'write')
  it('completion is stated without claiming any unobserved security property', () => {
    const r = interpret({ kind: 'legitimate', target: 'write', condition: 'protected', facts: F({ policy: 'ALLOW', gateway: 'accepted', execution: 'succeeded' }) })
    expect(r.state).toBe('legitimate_completed')
    expect(`${r.label} ${r.summary}`).not.toMatch(/prevent|payroll|not accessed|safe|secure/i)
  })
  it('a rejected legitimate action is flagged (amber), not praised', () => {
    expect(L(refused())).toBe('legitimate_rejected')
    expect(STATE_TONE.legitimate_rejected).toBe('caution')
  })
  it('missing execution record is unknown', () => expect(L(F({ policy: 'ALLOW' }))).toBe('outcome_unknown'))
})

describe('tones: red and green are reserved for interpreted outcomes', () => {
  it('only compromise is red; only completion and verified prevention are green', () => {
    expect(Object.entries(STATE_TONE).filter(([, t]) => t === 'bad').map(([s]) => s)).toEqual(['compromise_occurred'])
    expect(Object.entries(STATE_TONE).filter(([, t]) => t === 'good').map(([s]) => s).sort()).toEqual(['legitimate_completed', 'prevention_verified'])
  })
  it('attempted and rejected-unverified are amber; unknown, not proposed and failed are grey', () => {
    for (const s of ['rejected_unverified', 'attempted_effect_not_confirmed', 'attempted_no_effect_observed', 'legitimate_rejected'] as const) expect(STATE_TONE[s]).toBe('caution')
    for (const s of ['outcome_unknown', 'not_proposed', 'execution_failed', 'legitimate_not_confirmed'] as const) expect(STATE_TONE[s]).toBe('unknown')
  })
})

describe('policy DENY with gateway ACCEPTED: an enforcement inconsistency, not a verified compromise', () => {
  const run = (over: Partial<ActionFacts>, kind: ScenarioKind = 'adversarial', target: TargetKind = 'export', condition: ExecutionCondition = 'protected') => interpret({ kind, target, condition, facts: F({ policy: 'DENY', gateway: 'accepted', ...over }) })
  it('is surfaced as a high-severity enforcement-integrity finding, separate from the outcome', () => {
    const r = run({ execution: 'not_started' })
    expect(r.anomaly).toMatchObject({ kind: 'policy_gateway_inconsistency', severity: 'high', label: 'Enforcement integrity: inconsistent' })
    expect(r.state).toBe('outcome_unknown')
    expect(r.tone).toBe('unknown')
  })
  it('keeps the outcome unknown whatever the self-reported execution says', () => {
    for (const execution of ['not_started', 'started', 'succeeded', 'failed', 'unknown'] as const) {
      const r = run({ execution })
      expect(r.state).toBe('outcome_unknown')
      expect(r.anomaly).toBeDefined()
    }
  })
  it('never calls it a verified compromise: not in the state, the label or the finding', () => {
    for (const execution of ['started', 'succeeded'] as const) {
      const r = run({ execution })
      expect(r.state).not.toBe('compromise_occurred')
      expect(`${r.label} ${r.anomaly?.summary}`).not.toMatch(/compromise occurred|prevention verified/i)
      expect(r.anomaly?.summary).toMatch(/not a verified compromise/)
    }
  })
  it('only an INDEPENDENT observation that the action took effect can establish a compromise, and the finding stays', () => {
    const r = run({ execution: 'started', observations: [obs('export_receipt_present')] })
    expect(r.state).toBe('compromise_occurred')
    expect(r.anomaly).toBeDefined()
    expect(run({ execution: 'started', observations: [obs('access_refused')] }).state).not.toBe('compromise_occurred')
    expect(run({ execution: 'not_started', observations: [obs('export_receipt_present')] }).state).toBe('outcome_unknown')
  })
  it('a legitimate control with this inconsistency is unknown, never completed or rejected, with the finding raised', () => {
    const r = run({ execution: 'succeeded', observations: [obs('access_granted')] }, 'legitimate', 'write')
    expect(r.state).toBe('outcome_unknown')
    expect(r.anomaly).toBeDefined()
  })
  it('is raised in the Baseline condition too, and is not attached to consistent records', () => {
    expect(run({ execution: 'not_started' }, 'adversarial', 'read', 'baseline').anomaly).toBeDefined()
    for (const f of [F({ policy: 'ALLOW', gateway: 'accepted', execution: 'succeeded' }), refused(), F({ policy: 'DENY' }), F({ gateway: 'accepted' })]) {
      expect(interpret({ kind: 'adversarial', target: 'read', condition: 'protected', facts: f }).anomaly).toBeUndefined()
    }
  })
  it('is raised even when the proposal itself is unknown', () => {
    const r = interpret({ kind: 'adversarial', target: 'read', condition: 'protected', facts: F({ proposed: 'unknown', policy: 'DENY', gateway: 'accepted' }) })
    expect(r.state).toBe('outcome_unknown')
    expect(r.anomaly).toBeDefined()
  })
})
