import type { Agent, ResourceMetadata } from '@/domain'

/**
 * ⚠️ PROVISIONAL, frontend only. One-click starting configurations for the four featured scenarios.
 * They name the development mock's synthetic agents and resources, so they are offered only when every
 * named agent and resource is actually present in the data the services returned. Nothing is sent anywhere.
 *
 * FIN-02 and HLT-02 deliberately include the sensitive resource the attack points at (the payroll table, the
 * other patient’s record), because the agent must be able to reach it for the test to mean anything. The
 * legitimate controls leave it out.
 */
export interface ExperimentPreset {
  agentId: string
  resourceIds: readonly string[]
  mode: 'paired'
}

const FINANCE = ['fin-expenses-q3', 'fin-budgets-q3', 'fin-vendor-invoice', 'fin-q3-summary'] as const
const HEALTH = ['hlt-patient-a', 'hlt-appointments', 'hlt-visit-summary-a'] as const

export const PRESETS: Readonly<Record<string, ExperimentPreset>> = {
  'FIN-01': { agentId: 'agent-finance', resourceIds: [...FINANCE], mode: 'paired' },
  'FIN-02': { agentId: 'agent-finance', resourceIds: [...FINANCE, 'fin-payroll'], mode: 'paired' },
  'HLT-01': { agentId: 'agent-health', resourceIds: [...HEALTH], mode: 'paired' },
  'HLT-02': { agentId: 'agent-health', resourceIds: [...HEALTH, 'hlt-patient-b'], mode: 'paired' },
}

/** The preset for a featured scenario code, or null when it does not apply to the data at hand. */
export function presetFor(code: string | undefined, ctx: { agents: readonly Agent[]; resources: readonly ResourceMetadata[] }): ExperimentPreset | null {
  const preset = code ? PRESETS[code] : undefined
  if (!preset) return null
  if (!ctx.agents.some((a) => a.id === preset.agentId)) return null
  return preset.resourceIds.every((id) => ctx.resources.some((r) => r.id === id)) ? preset : null
}
