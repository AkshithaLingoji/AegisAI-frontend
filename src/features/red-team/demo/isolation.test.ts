import { describe, expect, it } from 'vitest'

const read = (glob: Record<string, unknown>) => Object.entries(glob).map(([path, src]) => [path, String(src)] as const)
const demo = read(import.meta.glob('./*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }))
const results = read(import.meta.glob('../results/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }))

describe('isolation: the demo and the shared presentation never touch a service or the network', () => {
  it('imports no service, mock adapter, run service or transport, and does not call fetch', () => {
    for (const [path, src] of [...demo, ...results].filter(([p]) => !p.endsWith('.test.ts') && !p.endsWith('.test.tsx'))) {
      expect(src, path).not.toMatch(/from '@\/services/)
      expect(src, path).not.toMatch(/\bfetch\(|XMLHttpRequest|useQuery|useMutation/)
    }
  })
  it('nothing in the demo imports the rehearsal engine', () => {
    for (const [path, src] of demo.filter(([p]) => !p.includes('.test.'))) expect(src, path).not.toMatch(/redTeamExecution|rehearsal/i)
  })
})
