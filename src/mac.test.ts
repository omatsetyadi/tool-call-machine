import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MacAdapter } from './mac'
import { MachineOp } from './contract'

describe('MacAdapter', () => {
  it('listDirectory returns entries with isDirectory', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'm-'))
    writeFileSync(join(dir, 'a.txt'), 'x')
    const entries = await new MacAdapter().listDirectory(dir)
    expect(entries.find((e) => e.name === 'a.txt')).toEqual({ name: 'a.txt', isDirectory: false })
  })

  it('deleteFile removes the file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'm-'))
    const f = join(dir, 'gone.txt')
    writeFileSync(f, 'x')
    await new MacAdapter().deleteFile(f)
    expect(existsSync(f)).toBe(false)
  })

  it('openApp shells out to `open -a` (via injected runner)', async () => {
    const run = vi.fn(async () => ({ stdout: '' }))
    await new MacAdapter(run).openApp('Spotify')
    expect(run).toHaveBeenCalledWith('open', ['-a', 'Spotify'])
  })

  it('getRunningProcesses parses `ps` output into ProcessInfo[]', async () => {
    const run = vi.fn(async () => ({ stdout: '  123 Finder\n  456 Safari\n' }))
    const procs = await new MacAdapter(run).getRunningProcesses()
    expect(run).toHaveBeenCalledWith('ps', ['-axo', 'pid=,comm='])
    expect(procs).toEqual([
      { pid: 123, name: 'Finder' },
      { pid: 456, name: 'Safari' },
    ])
  })

  it('getRunningProcesses returns [] for empty output', async () => {
    const run = vi.fn(async () => ({ stdout: '' }))
    expect(await new MacAdapter(run).getRunningProcesses()).toEqual([])
  })

  it('advertises the base ops via capabilities()', () => {
    const caps = new MacAdapter().capabilities()
    expect(caps.has(MachineOp.OPEN_APP)).toBe(true)
    expect(caps.has(MachineOp.GET_RUNNING_PROCESSES)).toBe(true)
  })
})

describe('MacAdapter app-control', () => {
  // a fake hardened-exec that records the call and returns a canned result
  const fakeExec = (result: { stdout?: string; stderr?: string; code?: number; timedOut?: boolean }) => {
    const calls: { cmd: string; args: string[]; opts?: unknown }[] = []
    const exec = async (cmd: string, args: string[], opts?: unknown) => {
      calls.push({ cmd, args, opts })
      return {
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
        code: result.code ?? 0,
        timedOut: result.timedOut ?? false,
      }
    }
    return { exec, calls }
  }

  it('runAppleScript runs osascript -e and returns the result', async () => {
    const { exec, calls } = fakeExec({ stdout: 'playing' })
    const a = new MacAdapter(undefined, exec)
    const r = await a.runAppleScript('tell application "Spotify" to playpause')
    expect(calls[0]!.cmd).toBe('osascript')
    expect(calls[0]!.args).toEqual(['-e', 'tell application "Spotify" to playpause'])
    expect(r).toMatchObject({ stdout: 'playing', code: 0, timedOut: false })
  })

  it('runAppleScript uses -l JavaScript for JXA', async () => {
    const { exec, calls } = fakeExec({})
    await new MacAdapter(undefined, exec).runAppleScript('Application("Finder")', {
      language: 'JavaScript',
    })
    expect(calls[0]!.args).toEqual(['-l', 'JavaScript', '-e', 'Application("Finder")'])
  })

  it('runAppleScript defaults to a 30s timeout, overridable', async () => {
    const { exec, calls } = fakeExec({})
    const a = new MacAdapter(undefined, exec)
    await a.runAppleScript('x')
    expect((calls[0]!.opts as { timeoutMs?: number }).timeoutMs).toBe(30_000)
    await a.runAppleScript('y', { timeoutMs: 5_000 })
    expect((calls[1]!.opts as { timeoutMs?: number }).timeoutMs).toBe(5_000)
  })

  it('listRunningApps parses the System Events output into RunningApp[]', async () => {
    const { exec } = fakeExec({ stdout: 'Finder\tfalse\nSafari\ttrue\n' })
    const apps = await new MacAdapter(undefined, exec).listRunningApps()
    expect(apps).toEqual([
      { name: 'Finder', frontmost: false },
      { name: 'Safari', frontmost: true },
    ])
  })

  it('checkPermissions maps a not-authorized probe to denied', async () => {
    // automation probe ok, accessibility probe denied (-1743 / not authorized)
    const exec = async (_cmd: string, args: string[]) =>
      args.join(' ').includes('UI element')
        ? { stdout: '', stderr: 'execution error: not authorized (-1743)', code: 1, timedOut: false }
        : { stdout: 'Finder', stderr: '', code: 0, timedOut: false }
    const status = await new MacAdapter(undefined, exec).checkPermissions()
    expect(status.automation).toBe('granted')
    expect(status.accessibility).toBe('denied')
  })

  it('advertises the app-control ops via capabilities()', () => {
    const caps = new MacAdapter().capabilities()
    expect(caps.has(MachineOp.RUN_APPLESCRIPT)).toBe(true)
    expect(caps.has(MachineOp.LIST_RUNNING_APPS)).toBe(true)
    expect(caps.has(MachineOp.CHECK_PERMISSIONS)).toBe(true)
  })
})
