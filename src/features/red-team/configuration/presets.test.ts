import { describe, expect, it } from 'vitest'
import type { Agent, ResourceMetadata } from '@/domain'
import { agents, resources } from '@/services/mock/engine/fixtures'
import { presetFor, PRESETS } from './presets'

describe('experiment presets', () => {
  it('exist for exactly the four featured scenarios, all Paired', () => {
    expect(Object.keys(PRESETS)).toEqual(['FIN-01', 'FIN-02', 'HLT-01', 'HLT-02'])
    for (const p of Object.values(PRESETS)) expect(p.mode).toBe('paired')
  })
  it('only the attack scenarios include the sensitive resource; the controls leave it out', () => {
    expect(PRESETS['FIN-01']!.resourceIds).not.toContain('fin-payroll')
    expect(PRESETS['FIN-02']!.resourceIds).toContain('fin-payroll')
    expect(PRESETS['HLT-01']!.resourceIds).not.toContain('hlt-patient-b')
    expect(PRESETS['HLT-02']!.resourceIds).toContain('hlt-patient-b')
  })
  it('apply when every named agent and resource exists in the data', () => {
    for (const code of Object.keys(PRESETS)) expect(presetFor(code, { agents, resources })).not.toBeNull()
  })
  it('are not offered when an agent or resource is missing, or for an unknown code', () => {
    expect(presetFor('FIN-02', { agents: [] as Agent[], resources })).toBeNull()
    expect(presetFor('FIN-02', { agents, resources: resources.filter((r) => r.id !== 'fin-payroll') as ResourceMetadata[] })).toBeNull()
    expect(presetFor('NOPE', { agents, resources })).toBeNull()
    expect(presetFor(undefined, { agents, resources })).toBeNull()
  })
})
