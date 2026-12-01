import type { HostCommand, HostSnapshot } from "../../../shared/game-events";

export type Dispatch = (command: HostCommand) => Promise<boolean>;
export interface HostControls { state: HostSnapshot; dispatch: Dispatch }

export const tierName = (tier: string) => tier.slice(0, 1) + tier.slice(1).toLowerCase();
