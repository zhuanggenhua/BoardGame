import type { AuthoritativeCommandSeatControllerType } from './authoritativeCommandExecutor';

/** 玩家可沿用上次收到的版本，AI 仍须匹配全局权威版本。 */
export function isStatePreconditionSatisfied(args: {
    expectedStateID: number;
    stateID: number;
    playerId: string;
    seatControllerType: AuthoritativeCommandSeatControllerType;
    lastBroadcastedStateIDs?: ReadonlyMap<string, number>;
}): boolean {
    return args.expectedStateID === args.stateID
        || (args.seatControllerType === 'human'
            && args.expectedStateID < args.stateID
            && args.lastBroadcastedStateIDs?.get(args.playerId) === args.expectedStateID);
}
