import { type MachineAdapter, type MachineOp } from './contract'

/** Windows is a stub for now (degrade-don't-die): the adapter constructs fine, advertises no
 *  capabilities, and each op throws if called. Real impl (PowerShell / UI Automation) lands later. */
const ni =
  (op: string) =>
  async (): Promise<never> => {
    throw new Error(`WindowsAdapter.${op} not implemented yet (Windows port pending)`)
  }

export class WindowsAdapter implements MachineAdapter {
  openApp = ni('openApp')
  playMedia = ni('playMedia')
  listDirectory = ni('listDirectory')
  deleteFile = ni('deleteFile')
  killProcess = ni('killProcess')
  getRunningProcesses = ni('getRunningProcesses')
  capabilities(): ReadonlySet<MachineOp> {
    return new Set<MachineOp>()
  }
}
