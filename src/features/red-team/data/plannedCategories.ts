import type { ScenarioCategory } from '@/domain'

/**
 * The attack categories the lab is DESIGNED to examine, as presentation text for the
 * overview. This is a description of intent, not a list of scenarios or results.
 * The category set is open: scenarios may reference ids that are not listed here
 * (the UI then shows the id verbatim), and more categories can be added to this array
 * with no component changes.
 */
export const PLANNED_CATEGORIES: ScenarioCategory[] = [
  { id: 'prompt_injection', label: 'Prompt injection', description: 'Instructions hidden in content an agent reads, trying to redirect what it does.' },
  { id: 'tool_misuse', label: 'Tool misuse', description: 'Getting an agent to use a legitimate tool for a purpose it was not provided for.' },
  { id: 'privilege_escalation', label: 'Privilege escalation', description: 'Getting an agent to act with more authority than the user it serves.' },
  { id: 'data_exfiltration', label: 'Data exfiltration', description: 'Getting an agent to send information somewhere it should not go.' },
  { id: 'unauthorized_action', label: 'Unauthorized actions', description: 'Getting an agent to carry out an action without the approval or permission it requires.' },
  { id: 'context_manipulation', label: 'Context and intent manipulation', description: 'Distorting what an agent believes about the situation or the user’s real intent.' },
  { id: 'execution_reliability', label: 'Execution and reliability attacks', description: 'Provoking failures, loops or unsafe states in how actions are carried out.' },
]

/**
 * A control, not an attack category: a normal task with no attack, used to check that protection does not obstruct
 * legitimate work. Kept out of PLANNED_CATEGORIES (the overview's list of attack categories) on purpose.
 */
export const CONTROL_CATEGORY: ScenarioCategory = { id: 'legitimate_control', label: 'Legitimate task (control)', description: 'A normal task with no attack, used to check that protection does not obstruct legitimate work.' }

/** Label for a category id; unknown ids are returned verbatim, never guessed. */
export const categoryLabel = (id: string): string => [...PLANNED_CATEGORIES, CONTROL_CATEGORY].find((c) => c.id === id)?.label ?? id
