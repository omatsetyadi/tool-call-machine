import { spawn } from 'node:child_process'

export interface ExecOptions {
  /** Kill the child after this many ms (SIGTERM, then SIGKILL after a grace). Unset = no timeout. */
  timeoutMs?: number
  /** Cap each of stdout/stderr at this many chars (default 16 KB), appending a truncation marker. */
  maxOutputBytes?: number
  /** Abort the run (kills the child). */
  signal?: AbortSignal
}

export interface ExecResult {
  stdout: string
  stderr: string
  code: number
  timedOut: boolean
}

/** Injectable exec runner — lets adapters be unit-tested without spawning a real process. */
export type ExecRunner = (cmd: string, args: string[], opts?: ExecOptions) => Promise<ExecResult>

const DEFAULT_MAX_OUTPUT = 16 * 1024
const TRUNCATED = '\n…[truncated]'
const SIGKILL_GRACE_MS = 2000

/** Supervised child-process run: **stdin is closed** (interactive commands get EOF and exit
 *  instead of hanging), output is **capped**, and an optional **timeout** kills a stuck child.
 *  Never hangs the caller and never buffers unbounded memory. */
export const execHardened: ExecRunner = (cmd, args, opts = {}) =>
  new Promise<ExecResult>((resolve, reject) => {
    const max = opts.maxOutputBytes ?? DEFAULT_MAX_OUTPUT
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], signal: opts.signal })
    let stdout = ''
    let stderr = ''
    let timedOut = false

    // Append a chunk while respecting the cap; once full, stop appending and mark it once.
    const cap = (cur: string, chunk: string): string => {
      if (cur.length >= max) return cur
      const room = max - cur.length
      return chunk.length <= room ? cur + chunk : cur + chunk.slice(0, room) + TRUNCATED
    }
    child.stdout?.on('data', (d: Buffer) => {
      stdout = cap(stdout, d.toString())
    })
    child.stderr?.on('data', (d: Buffer) => {
      stderr = cap(stderr, d.toString())
    })

    let timer: NodeJS.Timeout | undefined
    if (opts.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        timedOut = true
        child.kill('SIGTERM')
        setTimeout(() => child.kill('SIGKILL'), SIGKILL_GRACE_MS).unref()
      }, opts.timeoutMs)
      timer.unref()
    }

    child.on('error', (e) => {
      if (timer) clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      if (timer) clearTimeout(timer)
      resolve({ stdout, stderr, code: code ?? 0, timedOut })
    })
  })
