/**
 * tool-call-machine — the machine adapter contract (pure, framework-agnostic, zero runtime deps).
 *
 * This absorbs what used to be a separate `machine-core` package: capability types, the
 * injectable shell `Runner`, `Platform`, the `MachineOp` set, and the `MachineAdapter` interface.
 * ONE library covers mac/windows/linux via runtime dispatch (see `makeMachine`); per-OS adapters
 * advertise the subset of ops they actually implement via `capabilities()`, so consumers expose
 * only what's real. Growth is additive: add a `MachineOp`, implement it where supported, advertise it.
 */

export interface FileEntry {
  name: string
  isDirectory: boolean
}

export interface ProcessInfo {
  pid: number
  name: string
}

/** A user-facing running application (not an OS process) — for app-control sensing. */
export interface RunningApp {
  name: string
  frontmost: boolean
}

/** The outcome of an `osascript` (AppleScript/JXA) run. `timedOut` is true when the script was
 *  killed by the timeout backstop (e.g. it was blocked on an app dialog). */
export interface AppleScriptResult {
  stdout: string
  stderr: string
  code: number
  timedOut: boolean
}

/** macOS TCC grant status for app-control (used by the permission doctor). `unknown` = couldn't
 *  determine (e.g. non-macOS, or the probe itself failed for an unrelated reason). */
export interface TccStatus {
  automation: 'granted' | 'denied' | 'unknown'
  accessibility: 'granted' | 'denied' | 'unknown'
}

/** Injectable shell runner so adapters are unit-testable without real side effects. */
export type Runner = (cmd: string, args: string[]) => Promise<{ stdout: string }>

/** Host operating system. */
export type Platform = 'mac' | 'windows' | 'linux'

const PLATFORM_BY_NODE: Partial<Record<NodeJS.Platform, Platform>> = {
  win32: 'windows',
  darwin: 'mac',
  linux: 'linux',
}

/** Map Node's `process.platform` to a `Platform`; unknown unix-likes fall back to 'linux'. */
export function currentPlatform(): Platform {
  return PLATFORM_BY_NODE[process.platform] ?? 'linux'
}

/** The set of operations a machine adapter can expose. A const object (no magic strings); each
 *  adapter advertises the subset it actually supports via {@link MachineAdapter.capabilities}. */
export const MachineOp = {
  // base OS operations (universal)
  OPEN_APP: 'openApp',
  PLAY_MEDIA: 'playMedia',
  LIST_DIRECTORY: 'listDirectory',
  DELETE_FILE: 'deleteFile',
  KILL_PROCESS: 'killProcess',
  GET_RUNNING_PROCESSES: 'getRunningProcesses',
  // app-control (Tier-1 native scripting)
  RUN_APPLESCRIPT: 'runAppleScript',
  LIST_RUNNING_APPS: 'listRunningApps',
  CHECK_PERMISSIONS: 'checkPermissions',
} as const
export type MachineOp = (typeof MachineOp)[keyof typeof MachineOp]

/** A cross-platform machine adapter. Base operations are universal; app-control ops are optional
 *  (present only where the OS supports them). `capabilities()` advertises exactly which ops this
 *  adapter implements on this host. */
export interface MachineAdapter {
  openApp(name: string): Promise<void>
  playMedia(uri: string): Promise<void>
  listDirectory(path: string): Promise<FileEntry[]>
  deleteFile(path: string): Promise<void>
  killProcess(pid: number): Promise<void>
  getRunningProcesses(): Promise<ProcessInfo[]>
  /** App-control: run an AppleScript/JXA script. Optional / capability-gated. */
  runAppleScript?(
    script: string,
    opts?: { language?: 'AppleScript' | 'JavaScript'; timeoutMs?: number },
  ): Promise<AppleScriptResult>
  /** App-control: the visible (non-background) running apps + which is frontmost. */
  listRunningApps?(): Promise<RunningApp[]>
  /** App-control: probe macOS TCC grant status (Automation / Accessibility). */
  checkPermissions?(): Promise<TccStatus>
  /** The ops this adapter actually implements on this host. */
  capabilities(): ReadonlySet<MachineOp>
}
