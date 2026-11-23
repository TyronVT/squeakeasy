// Feed lanes for the chain log (colour stripe + filters). Pure, so it is unit tested.

export type CallKind = 'raid' | 'defend' | 'build' | 'burrow';

/** Which lane a logged call belongs to: your raids, raids on you, the builder, or burrow/world upkeep. */
export function callKind(call: string): CallKind {
  if (call.startsWith('raid(you')) return 'defend';
  // Your raids, revenge raids and the sniffs you ask before them.
  if (call.startsWith('raid(') || call.startsWith('revenge(') || call.startsWith('sniff(')) return 'raid';
  if (call.startsWith('startUpgrade') || call.startsWith('finishUpgrade')) return 'build';
  return 'burrow';
}
