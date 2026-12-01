import { z } from "zod";
import catalog from "../content/forfeits.json";
import type { ForfeitCard } from "./forfeit-types";

export type * from "./forfeit-types";

const approvedIds = [
  "green_mild_wing", "green_face_art", "green_wall_sit", "green_exposed", "green_baby_photo",
  "green_hat", "green_t_rex", "green_moustache", "green_handcuffs",
  "yellow_medium_wing", "yellow_makeover", "yellow_barbershop", "yellow_push_ups", "yellow_group_photo",
  "yellow_human_billboard", "yellow_sock_puppet", "yellow_fashion_disaster",
  "red_hot_wing", "red_double_trouble", "red_wax_strip", "red_deluxe_makeover", "red_plank",
  "red_wall_of_shame", "red_double_punishment", "red_peoples_choice", "red_interrogation",
];

const cardSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tier: z.enum(["GREEN", "YELLOW", "RED"]),
  task: z.string().min(1),
  supplies: z.array(z.string().min(1)),
  guidance: z.string().min(1),
  requiresConsent: z.boolean(),
  ongoing: z.boolean(),
});

export function validateForfeitCatalog(raw: unknown): ForfeitCard[] {
  const cards = z.array(cardSchema).length(26).parse(raw);
  const ids = new Set(cards.map((card) => card.id));
  if (ids.size !== 26) throw new Error("Duplicate forfeit ID.");
  if (approvedIds.some((id) => !ids.has(id))) throw new Error("Unapproved forfeit lineup.");
  for (const [tier, count] of [["GREEN", 9], ["YELLOW", 8], ["RED", 9]] as const) {
    if (cards.filter((card) => card.tier === tier).length !== count)
      throw new Error(`Expected ${count} ${tier} card definitions.`);
  }
  for (const card of cards) {
    const approved = catalog.find((definition) => definition.id === card.id);
    if (!approved || card.name !== approved.name || card.tier !== approved.tier ||
      !card.id.startsWith(card.tier.toLowerCase() + "_") || card.task !== approved.task)
      throw new Error(`Unapproved forfeit ID, name, tier or task for ${card.id}.`);
    if (card.requiresConsent !== approved.requiresConsent || card.ongoing !== approved.ongoing)
      throw new Error(`Incorrect consent or reminder settings for ${card.id}.`);
  }
  return cards;
}

export const FORFEITS = validateForfeitCatalog(catalog);
