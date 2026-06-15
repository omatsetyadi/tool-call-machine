import { type MachineAdapter, type MachineOp } from './contract'

/** Linux is a stub for now (degrade-don't-die): constructs fine, advertises no capabilities,
 *  each op throws if called. Real impl (D-Bus / AT-SPI + xdotool/wmctrl) lands later. */
const ni =
  (op: string) =>
  async (): Promise<never> => {
    throw new Error(`LinuxAdapter.${op} not implemented yet (Linux port pending)`)
  }

export class LinuxAdapter implements MachineAdapter {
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
