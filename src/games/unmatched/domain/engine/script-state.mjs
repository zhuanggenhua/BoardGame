/** GenericStateMachineAction.execute；behavior 在跳过状态时自行推进状态。 */
export function* executeScriptStates(machine, { determineNextState, behavior }) {
  if (machine.lastAction !== null) machine.state = determineNextState(machine);
  while (machine.state !== null) {
    const action = behavior(machine);
    if (action === null) continue;
    yield action;
    machine.state = determineNextState(machine);
  }
}
