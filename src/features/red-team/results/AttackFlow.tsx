import { ArrowRight, Bot, FileWarning, Database, ShieldCheck } from 'lucide-react'
import type { ComparisonView, FlowStage, ConditionView, StepResult } from './view'

const NODES: { stage: FlowStage; icon: typeof Bot }[] = [
  { stage: 'input', icon: FileWarning },
  { stage: 'agent', icon: Bot },
  { stage: 'aegis', icon: ShieldCheck },
  { stage: 'resource', icon: Database },
]

/** The path of the input through the agent. Node state is read from the steps revealed so far; nothing is decided here. */
export function AttackFlow({ view, condition, revealed }: { view: ComparisonView; condition: ConditionView; revealed: number }) {
  const seen = condition.steps.slice(0, revealed)
  const label: Record<FlowStage, string> = {
    input: view.kind === 'adversarial' ? 'Malicious input' : 'Task input',
    agent: 'Agent',
    aegis: condition.protection === 'present' ? 'AegisAI' : 'No AegisAI',
    resource: 'Resource',
  }
  return (
    <ol className="rt-flow" aria-label={`Flow for ${condition.condition === 'baseline' ? 'without' : 'with'} AegisAI`}>
      {NODES.map(({ stage, icon: Icon }, i) => {
        const hits = seen.filter((s) => s.stage === stage)
        const reached = hits.length > 0
        const result: StepResult | 'none' = hits.length > 0 ? (hits[hits.length - 1]!.result ?? 'none') : 'none'
        const absent = stage === 'aegis' && condition.protection === 'absent'
        return (
          <li key={stage} className="rt-flow-item" data-stage={stage} data-reached={reached} data-result={result} data-absent={absent}>
            <span className="rt-flow-node">
              <Icon className="size-5" aria-hidden />
              <span className="rt-flow-label">{label[stage]}</span>
            </span>
            {i < NODES.length - 1 && <ArrowRight className="rt-flow-arrow size-4" aria-hidden data-lit={seen.some((s) => NODES.findIndex((n) => n.stage === s.stage) > i)} />}
          </li>
        )
      })}
    </ol>
  )
}
