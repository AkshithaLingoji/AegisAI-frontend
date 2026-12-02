# Red vs Green demo (simulated)

`/red-team/demo?scenario=FIN-01|FIN-02|HLT-01|HLT-02`, opened from the Overview ("See the difference") or from **Run Demo** on the Review page of a scenario that has a script. It is a frontend-only, scripted demonstration. It calls no service, starts no execution and never goes through the mock rehearsal.

## What it is not
No agent is attacked, no policy is evaluated, no gateway enforces anything and no evidence is produced. Every panel carries a SIMULATED badge and the page opens with a banner saying so.

## Structure
- `demo/scripts.ts`: the scripted data (the only part that is invented). Replaceable.
- `demo/usePlayback.ts`: only controls WHEN steps appear. Reduced motion shows everything at once.
- `results/view.ts`: `ComparisonView` / `ConditionView`, the frontend presentation model. Not a backend contract.
- `results/*`: presentation components (`ComparisonStage`, `ConditionPanel`, `AttackFlow`, `ContrastSummary`). They import no service.
- Outcomes are never authored: `results/outcome.ts` runs the existing `interpret()` on each condition's `ActionFacts`. The interpretation model and its verification requirements are unchanged, but demo outcomes are never worded as real: they read "SIMULATED COMPROMISE", "SIMULATED BLOCK" and "SIMULATED COMPLETION", and "Prevention verified" is never shown for demo data. A real source (`origin: 'source'`) keeps the existing interpretation wording.

## Connecting real results later
Write an adapter that turns a real execution into a `ComparisonView` with `origin: 'source'` (facts from `factsFromRun`, steps from the run's events, tool calls from its proposals, resource state from its state changes) and render it with `ComparisonStage`. Independent resource observations have no confirmed backend source yet, so a real condition shows none until the backend supplies them. Demo data must never be passed through that adapter, and the adapter must never be given demo scripts.
