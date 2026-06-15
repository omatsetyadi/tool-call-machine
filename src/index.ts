/**
 * tool-call-machine — pure, framework-agnostic machine + app-control operations.
 *
 * One library, all platforms: `makeMachine()` returns the adapter for the running OS (macOS real;
 * Windows/Linux are degrade-don't-die stubs). No Timmy / AI-framework imports — usable in any
 * project. The Timmy binding lives in the separate `timmy-plugin-machine`.
 */

import { MacAdapter } from './mac'
import { WindowsAdapter } from './windows'
import { LinuxAdapter } from './linux'
import type { MachineAdapter } from './contract'

export * from './contract'
export { MacAdapter } from './mac'
export { WindowsAdapter } from './windows'
export { LinuxAdapter } from './linux'

/** Construct the machine adapter for the running OS. On an unsupported platform the adapter still
 *  constructs (its ops throw when called and `capabilities()` is empty), so consumers degrade
 *  gracefully rather than crashing at startup. */
export function makeMachine(): MachineAdapter {
  switch (process.platform) {
    case 'darwin':
      return new MacAdapter()
    case 'win32':
      return new WindowsAdapter()
    default:
      return new LinuxAdapter()
  }
}
