// Feed lanes for the chain log (colour stripe + filters). Pure, so it is unit tested.

export type CallKind = 'raid' | 'defend' | 'build' | 'burrow';

/** Which lane a logged call belongs to: your raids, raids on you, the builder, or burrow/world upkeep. */
export function callKind(call: string): CallKind {
  if (call.startsWith('raid(you')) return 'defend';
  if (call.startsWith('raid(')) return 'raid';
  if (call.startsWith('startUpgrade') || call.startsWith('finishUpgrade')) return 'build';
  return 'burrow';
}
