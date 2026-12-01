import { FORFEITS } from "../shared/forfeit-content";
import type { ForfeitAction, ForfeitCard, ForfeitReminder, ForfeitTier, ForfeitView } from "../shared/forfeit-types";
import type { Rng } from "./rng";

const byId = new Map(FORFEITS.map((card) => [card.id, card]));
const DOUBLE = "red_double_punishment";
const CHOICE = "red_peoples_choice";
const TWO_MEMBERS = "red_double_trouble";
const handRestrictions = new Set(["green_t_rex", "green_handcuffs", "yellow_sock_puppet"]);

interface ActiveForfeit {
  status: ForfeitView["status"];
  tier: ForfeitTier;
  teamId: string;
  memberCount?: number;
  cardId: string | null;
  parentId: string | null;
  declined: string[];
  resolvedChildren: string[];
  childTotal: number;
}

/** Room-private, JSON-serializable. Only getForfeitView is sent to clients. */
export interface ForfeitState {
  disabledIds: string[];
  queues: Record<ForfeitTier, string[] | null>;
  history: Record<ForfeitTier, string[]>;
  active: ActiveForfeit | null;
  reminders: ForfeitReminder[];
  nextReminder: number;
}

export function createForfeits(disabledIds: string[] = []): ForfeitState {
  if (!Array.isArray(disabledIds) || disabledIds.some((id) => !byId.has(id)))
    throw new Error("Unknown forfeit setting.");
  return {
    disabledIds: [...new Set(disabledIds)],
    queues: { GREEN: null, YELLOW: null, RED: null },
    history: { GREEN: [], YELLOW: [], RED: [] },
    active: null, reminders: [], nextReminder: 1,
  };
}

export function beginForfeit(state: ForfeitState, tier: ForfeitTier, teamId: string, memberCount?: number) {
  state.active = {
    status: "READY", tier, teamId, memberCount, cardId: null, parentId: null,
    declined: [], resolvedChildren: [], childTotal: 0,
  };
}

export function expireForfeits(state: ForfeitState, teamId: string) {
  state.reminders = state.reminders.filter((reminder) => reminder.teamId !== teamId);
}

function eligibleCards(state: ForfeitState, tier: ForfeitTier, choice = false) {
  const active = state.active!;
  return FORFEITS.filter((card) =>
    card.tier === tier && !state.disabledIds.includes(card.id) && !active.declined.includes(card.id) &&
    !active.resolvedChildren.includes(card.id) && (card.id !== TWO_MEMBERS || active.memberCount !== 1) &&
    (!choice || (card.id !== DOUBLE && card.id !== CHOICE)));
}

function prepareQueue(state: ForfeitState, tier: ForfeitTier, eligible: ForfeitCard[], rng: Rng) {
  // Keep temporarily ineligible cards in the queue for teams that can draw them.
  const queue = state.queues[tier] ??= rng.shuffle(
    FORFEITS.filter((card) => card.tier === tier && !state.disabledIds.includes(card.id)).map((card) => card.id));
  const ids = eligible.map((card) => card.id);
  if (ids.length && !queue.some((id) => ids.includes(id))) {
    const refill = rng.shuffle(ids);
    const last = state.history[tier].at(-1);
    if (refill.length > 1 && refill[0] === last) refill.push(refill.shift()!);
    queue.push(...refill);
  }
  return queue;
}

function takeCard(state: ForfeitState, card: ForfeitCard) {
  const queue = state.queues[card.tier]!;
  queue.splice(queue.indexOf(card.id), 1);
  state.history[card.tier].push(card.id);
  const active = state.active!;
  active.cardId = card.id;
  active.status = active.parentId ? "CHILD" : "CARD";
}

function draw(state: ForfeitState, rng: Rng) {
  const active = state.active!;
  const tier = active.parentId === DOUBLE ? "GREEN" : active.tier;
  const eligible = eligibleCards(state, tier, active.parentId === CHOICE);
  const queue = prepareQueue(state, tier, eligible, rng);
  const next = queue.find((id) => eligible.some((card) => card.id === id));
  if (!next) {
    active.status = "EMPTY";
    active.cardId = null;
    return;
  }
  takeCard(state, byId.get(next)!);
  if (next === CHOICE) {
    active.status = "CHOICE";
    prepareQueue(state, "RED", eligibleCards(state, "RED", true), rng);
  }
}

function availableChoices(state: ForfeitState) {
  const queue = state.queues.RED ?? [];
  // Catalog order deliberately conceals the shuffled queue order.
  return eligibleCards(state, "RED", true).filter((card) => queue.includes(card.id));
}

export function getForfeitView(state: ForfeitState, host: boolean): ForfeitView | null {
  const active = state.active;
  if (!active) return null;
  return {
    status: active.status, tier: active.tier, teamId: active.teamId,
    card: byId.get(active.cardId ?? "") ?? null,
    parent: byId.get(active.parentId ?? "") ?? null,
    progress: active.parentId === DOUBLE ? { completed: active.resolvedChildren.length, total: active.childTotal } : null,
    choices: host && active.status === "CHOICE" ? availableChoices(state) : [],
  };
}

function settleCard(state: ForfeitState, rng: Rng) {
  const active = state.active!;
  if (active.parentId === DOUBLE && active.cardId) {
    active.resolvedChildren.push(active.cardId);
    if (active.resolvedChildren.length < active.childTotal) {
      draw(state, rng);
      return;
    }
  }
  active.status = "DONE";
}

function nomineeName(name: unknown) {
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80)
    throw new Error("Enter a participant's name or nickname (up to 80 characters).");
  return name.trim();
}

function complete(state: ForfeitState, action: Extract<ForfeitAction, { type: "COMPLETE" }>, rng: Rng) {
  const active = state.active!;
  if (active.status !== "CARD" && active.status !== "CHILD") throw new Error("Reveal a task first.");
  const card = byId.get(active.cardId!)!;
  if (card.id === DOUBLE) {
    active.childTotal = Math.min(2, eligibleCards(state, "GREEN").length);
    active.parentId = DOUBLE;
    draw(state, rng);
    return;
  }
  if (card.requiresConsent && action.consent !== true) throw new Error("Confirm the participant agrees, substitute or waive.");
  if (card.id === TWO_MEMBERS) {
    const first = nomineeName(action.nominee);
    const second = nomineeName(action.secondNominee);
    if (first.toLowerCase() === second.toLowerCase()) throw new Error("Nominate two different consenting team members.");
  }
  if (card.ongoing) {
    const nominee = nomineeName(action.nominee);
    if (handRestrictions.has(card.id)) {
      state.reminders = state.reminders.filter((reminder) =>
        !(reminder.teamId === active.teamId && reminder.nominee.toLowerCase() === nominee.toLowerCase() && handRestrictions.has(reminder.cardId)));
    }
    state.reminders.push({ id: String(state.nextReminder++), teamId: active.teamId, nominee, cardId: card.id, name: card.name });
  }
  settleCard(state, rng);
}

export function actForfeit(state: ForfeitState, action: ForfeitAction, rng: Rng) {
  if (action.type === "END_REMINDER") {
    if (!state.reminders.some((reminder) => reminder.id === action.id)) throw new Error("This reminder has ended.");
    state.reminders = state.reminders.filter((reminder) => reminder.id !== action.id);
    return;
  }
  const active = state.active;
  if (!active || active.status === "DONE") throw new Error("There is no pending forfeit.");
  switch (action.type) {
    case "DRAW":
      if (active.status !== "READY") throw new Error("This card has already been drawn.");
      draw(state, rng);
      break;
    case "REDRAW":
      if (!active.cardId || active.status === "READY") throw new Error("Reveal a card first.");
      active.declined.push(active.cardId);
      draw(state, rng);
      break;
    case "WAIVE":
      settleCard(state, rng);
      break;
    case "COMPLETE":
      complete(state, action, rng);
      break;
    case "CHOOSE": {
      const card = availableChoices(state).find((option) => option.id === action.cardId);
      if (active.status !== "CHOICE" || !card) throw new Error("Select an available Red alternative.");
      active.parentId = CHOICE;
      takeCard(state, card);
      break;
    }
    default:
      throw new Error("Unknown forfeit action.");
  }
}
