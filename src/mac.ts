import { readdir, rm } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  MachineOp,
  type AppleScriptResult,
  type FileEntry,
  type MachineAdapter,
  type ProcessInfo,
  type RunningApp,
  type Runner,
  type TccStatus,
} from './contract'
import { execHardened, type ExecRunner } from './exec'

const defaultRunner: Runner = async (cmd, args) => {
  const { stdout } = await promisify(execFile)(cmd, args)
  return { stdout }
}

/** Ops the macOS adapter implements. */
const MAC_OPS: ReadonlySet<MachineOp> = new Set<MachineOp>([
  MachineOp.OPEN_APP,
  MachineOp.PLAY_MEDIA,
  MachineOp.LIST_DIRECTORY,
  MachineOp.DELETE_FILE,
  MachineOp.KILL_PROCESS,
  MachineOp.GET_RUNNING_PROCESSES,
  MachineOp.RUN_APPLESCRIPT,
  MachineOp.LIST_RUNNING_APPS,
  MachineOp.CHECK_PERMISSIONS,
])

const DEFAULT_SCRIPT_TIMEOUT_MS = 30_000
const PROBE_TIMEOUT_MS = 10_000

/** System Events script: emit `name<TAB>frontmost` per visible app, one per line. */
const LIST_APPS_SCRIPT = [
  'tell application "System Events"',
  'set out to ""',
  'repeat with p in (every process whose background only is false)',
  'set out to out & (name of p) & (ASCII character 9) & (frontmost of p) & linefeed',
  'end repeat',
  'return out',
  'end tell',
].join('\n')

const AUTOMATION_PROBE = 'tell application "System Events" to return name of first process'
const ACCESSIBILITY_PROBE =
  'tell application "System Events" to tell process "Finder" to return (exists UI element 1)'

/** osascript not-authorized signatures (TCC denied). */
const TCC_DENIED = /-1743|not authorized|not allowed/i

export class MacAdapter implements MachineAdapter {
  constructor(
    private readonly run: Runner = defaultRunner,
    private readonly exec: ExecRunner = execHardened,
  ) {}

  async openApp(name: string): Promise<void> {
    await this.run('open', ['-a', name])
  }

  async playMedia(uri: string): Promise<void> {
    await this.run('open', [uri])
  }

  async listDirectory(path: string): Promise<FileEntry[]> {
    const ents = await readdir(path, { withFileTypes: true })
    return ents.map((e) => ({ name: e.name, isDirectory: e.isDirectory() }))
  }

  async deleteFile(path: string): Promise<void> {
    await rm(path)
  }

  async killProcess(pid: number): Promise<void> {
    process.kill(pid)
  }

  async getRunningProcesses(): Promise<ProcessInfo[]> {
    const { stdout } = await this.run('ps', ['-axo', 'pid=,comm='])
    return stdout
      .trim()
      .split('\n')
      .map((line) => {
        const m = line.trim().match(/^(\d+)\s+(.*)$/)
        return m ? { pid: Number(m[1]), name: m[2]! } : null
      })
      .filter((p): p is ProcessInfo => p !== null)
  }

  // ── app-control (Tier-1 native scripting) ──────────────────────────────────

  async runAppleScript(
    script: string,
    opts: { language?: 'AppleScript' | 'JavaScript'; timeoutMs?: number } = {},
  ): Promise<AppleScriptResult> {
    const args =
      opts.language === 'JavaScript' ? ['-l', 'JavaScript', '-e', script] : ['-e', script]
    return this.exec('osascript', args, { timeoutMs: opts.timeoutMs ?? DEFAULT_SCRIPT_TIMEOUT_MS })
  }

  async listRunningApps(): Promise<RunningApp[]> {
    const { stdout } = await this.exec('osascript', ['-e', LIST_APPS_SCRIPT], {
      timeoutMs: PROBE_TIMEOUT_MS,
    })
    return stdout
      .trim()
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => {
        const [name, frontmost] = line.split('\t')
        return { name: name ?? '', frontmost: frontmost?.trim() === 'true' }
      })
  }

  async checkPermissions(): Promise<TccStatus> {
    const automation = this.classifyProbe(
      await this.exec('osascript', ['-e', AUTOMATION_PROBE], { timeoutMs: PROBE_TIMEOUT_MS }),
    )
    const accessibility = this.classifyProbe(
      await this.exec('osascript', ['-e', ACCESSIBILITY_PROBE], { timeoutMs: PROBE_TIMEOUT_MS }),
    )
    return { automation, accessibility }
  }

  private classifyProbe(r: { code: number; stderr: string }): TccStatus['automation'] {
    if (r.code === 0) return 'granted'
    if (TCC_DENIED.test(r.stderr)) return 'denied'
    return 'unknown'
  }

  capabilities(): ReadonlySet<MachineOp> {
    return MAC_OPS
  }
}
