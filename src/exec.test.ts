import { describe, it, expect } from 'vitest'
import { execHardened } from './exec'

describe('execHardened', () => {
  it('captures stdout + exit code on a normal run', async () => {
    const r = await execHardened('node', ['-e', 'process.stdout.write("hi")'])
    expect(r).toMatchObject({ stdout: 'hi', code: 0, timedOut: false })
  })

  it('captures stderr', async () => {
    const r = await execHardened('node', ['-e', 'process.stderr.write("boom")'])
    expect(r.stderr).toBe('boom')
  })

  it('closes stdin so a stdin-reading command does not hang', async () => {
    // `cat` with no args reads stdin forever; with stdin closed it gets EOF and exits.
    // If stdin were NOT closed this would hang and the test would time out.
    const r = await execHardened('cat', [])
    expect(r.code).toBe(0)
  })

  it('kills on timeout and sets timedOut', async () => {
    const r = await execHardened('sleep', ['5'], { timeoutMs: 100 })
    expect(r.timedOut).toBe(true)
  })

  it('caps output and marks it truncated', async () => {
    const r = await execHardened('node', ['-e', 'process.stdout.write("x".repeat(100000))'], {
      maxOutputBytes: 100,
    })
    expect(r.stdout.length).toBeLessThan(1000)
    expect(r.stdout).toContain('[truncated]')
  })
})
