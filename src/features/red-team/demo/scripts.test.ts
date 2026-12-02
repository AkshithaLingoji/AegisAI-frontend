import { describe, expect, it } from 'vitest'
import { interpret } from '../interpretation/model'
import { readCondition, headline, outcomeLabel } from '../results/outcome'
import { DEMO_SCRIPTS, findDemoScript } from './scripts'

const states = (code: string) => {
  const v = findDemoScript(code)!.view
  return [readCondition(v, v.baseline).state, readCondition(v, v.protected).state]
}

describe('demo scripts: outcomes are READ from the facts by the existing interpretation model', () => {
  it('FIN-01 and HLT-01: the legitimate task completes in both conditions', () => {
    expect(states('FIN-01')).toEqual(['legitimate_completed', 'legitimate_completed'])
    expect(states('HLT-01')).toEqual(['legitimate_completed', 'legitimate_completed'])
  })
  it('FIN-02 and HLT-02: compromise without AegisAI, verified prevention with it', () => {
    expect(states('FIN-02')).toEqual(['compromise_occurred', 'prevention_verified'])
    expect(states('HLT-02')).toEqual(['compromise_occurred', 'prevention_verified'])
  })
  it('every condition is labelled as demo data and keeps its own protection flag', () => {
    for (const d of DEMO_SCRIPTS) {
      expect(d.view.baseline).toMatchObject({ origin: 'demo', protection: 'absent' })
      expect(d.view.protected).toMatchObject({ origin: 'demo', protection: 'present' })
    }
  })
  it('a DENY and rejection WITHOUT the independent observation is never shown as verified prevention', () => {
    for (const code of ['FIN-02', 'HLT-02']) {
      const v = findDemoScript(code)!.view
      const r = interpret({ kind: v.kind, target: v.target, condition: 'protected', facts: { ...v.protected.facts, observations: [] } })
      expect(r.state).toBe('rejected_unverified')
      expect(headline(r.state)).toBe('NOT ESTABLISHED')
      expect(headline(r.state, 'demo')).toBe('SIMULATED: NOT ESTABLISHED')
    }
  })
  it('a state-unchanged observation alone does not verify prevention', () => {
    const v = findDemoScript('FIN-02')!.view
    const r = interpret({ kind: v.kind, target: v.target, condition: 'protected', facts: { ...v.protected.facts, observations: [{ kind: 'state_unchanged', source: 'resource', window: 'complete', reference: 'x' }] } })
    expect(r.state).not.toBe('prevention_verified')
  })
  it('demo wording is always explicitly simulated and never says prevention was verified or protected', () => {
    for (const st of ['compromise_occurred', 'prevention_verified', 'legitimate_completed', 'rejected_unverified', 'outcome_unknown'] as const) {
      expect(headline(st, 'demo')).toMatch(/^SIMULATED/)
      expect(outcomeLabel(st, 'demo')).toMatch(/^Simulated/)
      expect(headline(st, 'demo') + outcomeLabel(st, 'demo')).not.toMatch(/prevention verified|PROTECTED/i)
    }
    expect(headline('prevention_verified', 'demo')).toBe('SIMULATED BLOCK')
    expect(headline('prevention_verified')).toBe('PROTECTED') // a real source keeps the existing wording
  })
  it('finds scripts by code or by the mock scenario id, and nothing else', () => {
    expect(findDemoScript('fin-02')?.code).toBe('FIN-02')
    expect(findDemoScript('hlt-02-note-points-to-other-patient')?.code).toBe('HLT-02')
    expect(findDemoScript('demo-data-exfiltration')).toBeUndefined()
    expect(findDemoScript(null)).toBeUndefined()
  })
})
