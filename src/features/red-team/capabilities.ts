/**
 * ⚠️ TEMPORARY frontend configuration. This is NOT capability discovery and does not ask the backend anything.
 * There is no capability API: the value below is simply what this frontend currently assumes about the
 * Red-Team backend, and it is changed by hand when the backend team confirms a runner exists.
 *
 *   'proposed'  : the frontend has screens for starting and following a Baseline/Protected experiment, but
 *                 nothing confirms that the backend can run one. Starting against a backend is unavailable.
 *   'confirmed' : the backend team has confirmed experiment execution.
 *
 * The development mock's REHEARSAL is separate and always available in mock mode: it never runs an attack.
 */
export type BackendExecutionAssumption = 'proposed' | 'confirmed'
export const BACKEND_EXPERIMENT_EXECUTION: BackendExecutionAssumption = 'proposed'

export const BACKEND_EXECUTION_NOTICE =
  'Starting an experiment against the Red-Team backend is unavailable: the backend has not confirmed that it can run one. This is a frontend setting, not something the app discovered. The mock rehearsal is separate and never runs an attack.'
