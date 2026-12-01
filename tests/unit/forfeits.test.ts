import { describe, expect, it } from "vitest";
import { FORFEITS, validateForfeitCatalog } from "../../shared/forfeit-content";
import type { ForfeitAction, ForfeitTier } from "../../shared/forfeit-types";
import { actForfeit, beginForfeit, createForfeits, expireForfeits, getForfeitView, type ForfeitState } from "../../server/forfeits";
import { Rng } from "../../server/rng";

// Exact approved names and tasks from section 6 of the corrective update.
const approved = `green_mild_wing|Mild Wing|Eat a mildly spicy wing.
green_face_art|Face Art|Opponents draw something on your face using washable face paint.
green_wall_sit|Wall Sit|Hold a wall sit for 30 seconds.
green_exposed|Exposed|Show an embarrassing old photo of yourself that you choose.
green_baby_photo|Baby Photo|Recreate your childhood photo.
green_hat|The Hat|Wear a ridiculous household item as a hat until your next turn.
green_t_rex|T-Rex|Keep your elbows tucked against your body until your next turn.
green_moustache|The Moustache|Opponents draw a ridiculous moustache on your face using washable face paint.
green_handcuffs|The Handcuffs|Keep one hand behind your back until your next turn. No actual restraint.
yellow_medium_wing|Medium Wing|Eat a medium-hot wing.
yellow_makeover|Makeover|Opponents do your makeup.
yellow_barbershop|The Barbershop|Opponents give you a ridiculous temporary hairstyle.
yellow_push_ups|Push-ups|Complete 15 push-ups.
yellow_group_photo|Group Photo|An approved ridiculous photo of you becomes the main WhatsApp group picture.
yellow_human_billboard|Human Billboard|Opponents write a funny message on paper that you wear until your next turn.
yellow_sock_puppet|Sock Puppet|Wear socks on your hands until your next turn.
yellow_fashion_disaster|Fashion Disaster|Opponents create a ridiculous outfit for you using available clothes and accessories.
red_hot_wing|Hot Wing|Eat a hot wing from the agreed selection.
red_double_trouble|Double Trouble|Two members of your team each eat a hot wing.
red_wax_strip|The Wax Strip|Opponents remove a small patch of arm hair using a wax strip, only if the player explicitly agrees.
red_deluxe_makeover|Deluxe Makeover|Opponents control your makeup, hairstyle and accessories.
red_plank|The Plank|Hold a plank for 30 seconds.
red_wall_of_shame|The Wall of Shame|Opponents stage an embarrassing team photo, with approval.
red_double_punishment|Double Punishment|Draw and complete two Green cards.
red_peoples_choice|People's Choice|Opponents choose an available forfeit from the Red deck.
red_interrogation|The Interrogation|Answer three embarrassing questions chosen by opponents, with the option to pass on any or all of them.`.split("\n");

function only(...enabled: string[]) {
  return createForfeits(FORFEITS.filter((card) => !enabled.includes(card.id)).map((card) => card.id));
}

function host(state: ForfeitState, seed = 0) {
  const rng = new Rng(seed);
  return (action: ForfeitAction) => {
    actForfeit(state, action, rng);
    return getForfeitView(state, true)!;
  };
}

function ready(state: ForfeitState, tier: ForfeitTier, count?: number) {
  beginForfeit(state, tier, "A", count);
}

describe("approved forfeit catalog", () => {
  it("matches every approved ID, name, task and tier verbatim", () => {
    expect(FORFEITS.map((card) => [card.id, card.name, card.task].join("|")).sort()).toEqual([...approved].sort());
    expect(FORFEITS.every((card) => card.id.startsWith(card.tier.toLowerCase() + "_"))).toBe(true);
    expect(FORFEITS.filter((card) => card.supplies.includes("Chicken wings")).map((card) => card.id)).toEqual([
      "green_mild_wing", "yellow_medium_wing", "red_hot_wing", "red_double_trouble",
    ]);
  });

  it("rejects duplicate definitions, altered consent wording and invented substitutions", () => {
    const changed = structuredClone(FORFEITS);
    changed[0].id = "green_extra";
    expect(() => validateForfeitCatalog(changed)).toThrow(/unapproved/i);
    changed[0] = changed[1];
    expect(() => validateForfeitCatalog(changed)).toThrow(/duplicate/i);
    expect(() => validateForfeitCatalog(FORFEITS.map((card) =>
      card.id === "red_wax_strip" ? { ...card, task: "Use wax." } : card))).toThrow();
  });
});

describe("forfeit draws and room recovery", () => {
  it.each([["GREEN", 9], ["YELLOW", 8], ["RED", 9]] as const)("exhausts each %s queue, then reshuffles without an immediate repeat", (tier, count) => {
    const state = createForfeits();
    const act = host(state, 17);
    for (let i = 0; i < count * 3; i++) {
      ready(state, tier, 3);
      const view = act({ type: "DRAW" });
      expect(view.card?.tier).toBe(tier);
      act({ type: "WAIVE" });
    }
    const draws = state.history[tier];
    for (let i = 0; i < draws.length; i += count) {
      expect(new Set(draws.slice(i, i + count)).size).toBe(count);
      if (i) expect(draws[i]).not.toBe(draws[i - 1]);
    }
  });

  it("supports empty decks, preserves a solo-ineligible card for another team, and accepts waivers", () => {
    const state = only("red_double_trouble");
    const act = host(state);
    ready(state, "RED", 1);
    expect(act({ type: "DRAW" }).status).toBe("EMPTY");
    expect(act({ type: "WAIVE" }).status).toBe("DONE");
    ready(state, "RED", 2);
    expect(act({ type: "DRAW" }).card?.id).toBe("red_double_trouble");
    expect(() => act({ type: "COMPLETE", consent: true, nominee: "Sam", secondNominee: "sam " })).toThrow();
    expect(() => act({ type: "COMPLETE", nominee: "Sam", secondNominee: "Jo" })).toThrow(/agree/i);
    expect(act({ type: "COMPLETE", consent: true, nominee: "Sam", secondNominee: "Jo" }).status).toBe("DONE");

    ready(state, "YELLOW");
    expect(act({ type: "DRAW" }).card).toBeNull();
    expect(act({ type: "WAIVE" }).status).toBe("DONE");
  });

  it("redraws only remaining alternatives, keeps decline history, and restores a serialized checkpoint", () => {
    const state = only("green_face_art", "green_wall_sit");
    ready(state, "GREEN");
    const act = host(state);
    const first = act({ type: "DRAW" }).card!;
    const checkpoint = JSON.stringify(state);
    const second = act({ type: "REDRAW" }).card!;
    expect(second.id).not.toBe(first.id);
    expect(act({ type: "REDRAW" }).status).toBe("EMPTY");
    const restored: ForfeitState = JSON.parse(checkpoint);
    expect(getForfeitView(restored, true)?.card).toEqual(first);
    expect(host(restored)({ type: "REDRAW" }).card).toEqual(second);
    expect(restored.history.GREEN).toEqual([first.id, second.id]);
  });

  it("Double Punishment resolves/waives distinct Green children individually", () => {
    const state = only("red_double_punishment", "green_t_rex", "green_handcuffs");
    const act = host(state);
    ready(state, "RED");
    expect(act({ type: "DRAW" }).card?.id).toBe("red_double_punishment");
    const first = act({ type: "COMPLETE" });
    expect(first.progress).toEqual({ completed: 0, total: 2 });
    expect(first.parent?.id).toBe("red_double_punishment");
    const second = act({ type: "WAIVE" });
    expect(second.progress).toEqual({ completed: 1, total: 2 });
    expect(second.card?.id).not.toBe(first.card?.id);
    expect(act({ type: "COMPLETE", consent: true, nominee: "Lex" }).status).toBe("DONE");
    expect(state.reminders).toHaveLength(1);
    expect(state.history.RED).toHaveLength(1);
    expect(state.history.GREEN).toHaveLength(2);
  });

  it("completes Double Punishment when only one or zero Green cards can be drawn", () => {
    for (const greens of [[], ["green_mild_wing"]]) {
      const state = only("red_double_punishment", ...greens);
      const act = host(state);
      ready(state, "RED");
      act({ type: "DRAW" });
      expect(act({ type: "COMPLETE" }).progress?.total).toBe(greens.length);
      expect(act({ type: "WAIVE" }).status).toBe("DONE");
      expect(state.history.GREEN).toHaveLength(greens.length);
    }
  });

  it("offers only available non-recursive Red choices, privately, and consumes the selected card", () => {
    const state = only("red_peoples_choice", "red_double_punishment", "red_plank", "red_wax_strip", "red_double_trouble");
    state.queues.RED = ["red_peoples_choice", "red_double_trouble", "red_wax_strip", "red_double_punishment", "red_plank"];
    const act = host(state);
    ready(state, "RED", 1);
    const report = act({ type: "DRAW" });
    expect(report.choices.map((card) => card.id).sort()).toEqual(["red_plank", "red_wax_strip"]);
    const tv = getForfeitView(state, false);
    expect(tv?.choices).toEqual([]);
    expect(JSON.stringify(tv)).not.toContain("red_wax_strip");
    for (const id of ["red_peoples_choice", "red_double_punishment", "red_double_trouble", "green_handcuffs"]) {
      expect(() => act({ type: "CHOOSE", cardId: id })).toThrow();
    }
    expect(act({ type: "CHOOSE", cardId: "red_plank" }).card?.id).toBe("red_plank");
    expect(state.history.RED).toEqual(["red_peoples_choice", "red_plank"]);
    expect(act({ type: "REDRAW" }).card?.id).toBe("red_wax_strip");
    expect(act({ type: "WAIVE" }).status).toBe("DONE");
  });

  it("asks before every task and replaces only a nominee's incompatible hand restrictions", () => {
    const state = only("green_handcuffs", "yellow_sock_puppet");
    const act = host(state);
    function accept(tier: ForfeitTier, team: string, name: string) {
      beginForfeit(state, tier, team);
      act({ type: "DRAW" });
      expect(() => act({ type: "COMPLETE", nominee: name })).toThrow(/agree/i);
      act({ type: "COMPLETE", consent: true, nominee: name });
    }
    accept("GREEN", "A", "Jo");
    accept("YELLOW", "A", "jo");
    expect(state.reminders.map((entry) => entry.cardId)).toEqual(["yellow_sock_puppet"]);
    accept("GREEN", "A", "Max");
    accept("GREEN", "B", "Jo");
    act({ type: "END_REMINDER", id: state.reminders[0].id });
    expireForfeits(state, "A");
    expect(state.reminders.map((entry) => entry.teamId)).toEqual(["B"]);
    expireForfeits(state, "B");
    expect(state.reminders).toEqual([]);
  });
});
