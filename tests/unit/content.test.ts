import { describe, expect, it } from "vitest";
import { loadRawContent } from "../../scripts/load-content";
import { validateContent } from "../../shared/content-schema";

const raw = loadRawContent();
const { errors, content } = validateContent(raw);

describe("content validation", () => {
  it("passes", () => expect(errors).toEqual([]));
  it("has 13 mini-games and 13 + 13 forfeits", () => {
    expect(content!.minigames.filter((g) => g.enabled)).toHaveLength(13);
    expect(content!.forfeits.filter((f) => f.tier === "GREEN")).toHaveLength(13);
    expect(content!.forfeits.filter((f) => f.tier === "RED")).toHaveLength(13);
  });
  it("places confirmed cards in the right tiers with the confirmed wording", () => {
    const by = (id: string) => content!.forfeits.find((f) => f.id === id)!;
    expect(by("green_handcuffs").tier).toBe("GREEN");
    expect(content!.forfeits.filter((f) => f.name === "The Handcuffs")).toHaveLength(1);
    expect(by("red_interrogation").tier).toBe("RED");
    expect(by("red_interrogation").task).toMatch(/may pass/i);
    expect(by("red_wax_strip").tier).toBe("RED");
    expect(by("red_wax_strip").task).toMatch(/only if you (explicitly )?agree/i);
    expect(by("red_wax_strip").tags).toContain("PHYSICAL_CONTACT");
  });
  it("never contains Devil's Sandwich", () => {
    expect(JSON.stringify(raw)).not.toMatch(/devil'?s\s+sandwich/i);
  });
  it("rejects bad content", () => {
    const bad = structuredClone(raw) as any;
    bad.forfeits[0].task = "Make a Devil's Sandwich";
    bad.forfeits.push({ ...bad.forfeits[1] });
    bad.minigames[0].id = "Tap-Blitz";
    expect(validateContent(bad).errors.length).toBeGreaterThan(0);
  });
  it("rejects physical contact cards without consent wording", () => {
    const bad = structuredClone(raw) as any;
    bad.forfeits.find((f: any) => f.id === "red_wax_strip").task = "Opponents wax your arm.";
    expect(validateContent(bad).errors.join()).toMatch(/consent/);
  });
});
