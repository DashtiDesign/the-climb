import { describe, expect, it } from "vitest";
import type { ChallengeId } from "../../shared/challenge";
import type { Tier } from "../../shared/renderer-contract";
import {
  applyChallengeAction, challengeFormats, challengePackCount, challengePrivate, challengePublic,
  createChallenge, drawChallenge, newChallengeHistory, validateChallenges,
} from "../../server/challenges";
import { chainPhrases, chainWords, comparisons, photos } from "../../server/challenge-packs";
import { Rng } from "../../server/rng";

const approved: ChallengeId[] = ["same_brain","wavelength","quickfire","word_chain","charades","taboo","trivia","zoomed_in","the_connection","closest_wins","the_auction","category_battle","higher_lower"];
const tiers: Tier[] = ["GREEN","YELLOW","RED"];
function turn(id: ChallengeId, tier: Tier = "GREEN", pack = 0) {
  const rng = new Rng(88);
  const s = createChallenge(id,tier,pack,rng);
  const history = newChallengeHistory();
  history.used[id] = [pack];
  return {
    s, history,
    act: (action:string,value?:number) => applyChallengeAction(s,{action,value},history,rng),
    tv: () => challengePublic(s), phone: () => challengePrivate(s),
  };
}
describe("social challenge library", () => {
  it("validates all approved formats, tier goals, factual bases and photo stages", () => {
    expect(Object.keys(challengeFormats).sort()).toEqual([...approved].sort());
    expect(challengePackCount).toBeGreaterThanOrEqual(60);
    expect(validateChallenges()).toEqual([]);
  });

  it("avoids six recent formats, exhausts each pack pool before reuse, and supports small teams", () => {
    const history = newChallengeHistory();
    const rng = new Rng(9999);
    // Zoomed In has an easy and a hard photo pool; every other format has one pool.
    const seen: Record<string,number[]> = {};
    const pool = (id: ChallengeId, pack: number) => id === "zoomed_in" ? id + ":" + photos[pack].level : id;
    const size = (key: string) => key.startsWith("zoomed_in:")
      ? photos.filter(p => "zoomed_in:" + p.level === key).length : challengeFormats[key as ChallengeId].packs;
    for (let i=0; i<500; i++) {
      const previous = [...history.recent];
      const s = drawChallenge(tiers[i%3],{teamCount:2,memberCount:3},history,rng);
      expect(previous).not.toContain(s.id);
      const key = pool(s.id, s.pack);
      const packs = seen[key] ?? [];
      if (packs.length === size(key)) packs.length = 0;
      expect(packs).not.toContain(s.pack);
      seen[key] = [...packs,s.pack];
    }
    expect([...new Set(Object.keys(seen).map(k => k.split(":")[0]))].sort()).toEqual([...approved].sort());
    for (let i=0; i<100; i++) {
      const s = drawChallenge("RED",{teamCount:1,memberCount:1},history,rng);
      expect(challengeFormats[s.id].needsPartner || challengeFormats[s.id].needsOpponent).toBeFalsy();
    }
  });

  it.each(tiers)("counts simultaneous Same Brain attempts without requiring words on devices (%s)", tier => {
    const t = turn("same_brain",tier);
    const max = {GREEN:7,YELLOW:5,RED:3}[tier];
    for (let n=1;n<=max;n++) {
      expect(t.tv().progress).toContain(`${n} of ${max}`);
      t.act("next");
    }
    expect(t.phone().controls).toEqual([]);
    expect(() => t.act("next")).toThrow();
  });

  it("keeps Wavelength secret until the host commits a valid guess and reveals", () => {
    const t = turn("wavelength","RED");
    expect(t.phone().clue).toContain(String(t.s.target));
    expect(t.tv().scale?.target).toBeNull();
    expect(() => t.act("reveal")).toThrow();
    for (const invalid of [-1,101,0.5,NaN,Infinity]) expect(() => t.act("guess",invalid)).toThrow();
    // Locking in the team's number reveals the target in the same tap.
    t.act("guess",0);
    expect(t.tv().scale).toMatchObject({guess:0,target:t.s.target});
    expect(t.tv().reveal).toContain("distance "+t.s.target);
    expect(t.phone().suggested).toBe(t.s.target! <= 8 ? "SUCCESS" : "FAILURE");
    expect(() => t.act("guess",80)).toThrow();
  });

  it("uses tier goals, public categories and timers for Quickfire", () => {
    const goals = [3,3,5];
    tiers.forEach((tier,i) => {
      const t = turn("quickfire",tier);
      expect(t.tv().durationSeconds).toBe([10,5,5][i]);
      expect(t.tv().prompt).toBeTruthy();
      for (let count=0;count<goals[i];count++) t.act("correct");
      expect(t.s.done).toBe(true);
    });
  });

  it("checks each Word Chain join and reveals only words the host requests", () => {
    expect(() => chainWords(["coffee shop","window seat"])).toThrow();
    for (let pack=0;pack<chainPhrases.length;pack++) {
      const t = turn("word_chain","RED",pack);
      expect(t.tv().items.slice(1).every(w => w.length === 2 && w.endsWith("…"))).toBe(true);
      const words = chainWords(chainPhrases[pack]);
      while (!t.s.done) t.act("next");
      expect(t.tv().items).toEqual(words);
      expect(t.phone().clue).toBe(words.join(" → "));
    }
  });

  it.each(["taboo","charades"] as const)("keeps %s cards private through skips, progress, refill and reconnect", id => {
    const t = turn(id,"RED");
    const secret = t.phone().clue!;
    expect(JSON.stringify(t.tv())).not.toContain(secret.split("\n")[0]);
    t.act("skip");
    expect(t.phone().clue).not.toBe(secret);
    expect(t.s.score).toBe(0);
    for (let i=0;i<12;i++) t.act("skip");
    expect(t.s.pack).not.toBe(0);
    const restored = JSON.parse(JSON.stringify(t.s));
    expect(challengePrivate(restored)).toEqual(t.phone());
    expect(challengePublic(restored)).toEqual(t.tv());
    if (id === "taboo") expect(t.phone().clue?.split("Forbidden: ")[1].split(", ")).toHaveLength(5);
    t.act("correct"); expect(t.s.score).toBe(1);
  });

  it("shows choices only on Green Trivia; the host can reveal, score or accept a verbal alternative", () => {
    const easy = turn("trivia");
    expect(easy.tv().items).toContain(easy.phone().clue);
    expect(easy.tv().reveal).toBeNull();
    easy.act("reveal"); expect(easy.tv().reveal).toBe(easy.phone().clue);
    const firstQuestion = easy.tv().prompt, firstAnswer = easy.phone().clue;
    // One tap scores the question and moves straight to the next; the TV keeps the last answer.
    easy.act("correct");
    expect(easy.tv().prompt).not.toBe(firstQuestion);
    expect(easy.tv().reveal).toBeNull();
    expect(easy.tv().previous).toBe("Correct · " + firstAnswer);
    for (const tier of ["YELLOW","RED"] as const) {
      const t = turn("trivia",tier);
      expect(t.tv().items).toEqual([]);
      expect(JSON.stringify(t.tv())).not.toContain(t.phone().clue!);
    }
    // Red: one miss ends the streak and no further question is offered.
    const hard = turn("trivia","RED");
    hard.act("correct"); hard.act("incorrect");
    expect(hard.s.done).toBe(true);
    expect(hard.tv().progress).toContain("streak broken");
    expect(hard.phone().controls).toEqual([]);
    expect(hard.phone().suggested).toBe("FAILURE");
    expect(() => hard.act("correct")).toThrow();
    // Red: three right in a row completes it within one pack.
    const streak = turn("trivia","RED");
    streak.act("correct"); streak.act("correct"); streak.act("correct");
    expect(streak.s.done).toBe(true);
    expect(streak.tv().progress).toContain("streak complete");
    expect(streak.s.pack).toBe(0);
    expect(streak.phone().suggested).toBe("SUCCESS");
  });

  it.each(["GREEN","YELLOW"] as const)("ends %s trivia as soon as 2 of 3 is decided", tier => {
    const pass = turn("trivia",tier);
    pass.act("correct"); pass.act("correct");
    expect(pass.s.done).toBe(true);
    expect(pass.tv().progress).toContain("target reached");
    const fail = turn("trivia",tier);
    fail.act("incorrect"); expect(fail.s.done).toBe(false);
    fail.act("incorrect");
    expect(fail.s.done).toBe(true);
    expect(fail.tv().progress).toContain("too many misses");
    const decider = turn("trivia",tier);
    decider.act("correct"); decider.act("incorrect"); expect(decider.s.done).toBe(false);
    decider.act("correct"); expect(decider.s.done).toBe(true);
  });

  it("emits one sound cue per scored answer and none for neutral taps", () => {
    const t = turn("trivia","YELLOW");
    expect(t.tv().cue).toBeNull();
    t.act("correct"); expect(t.tv().cue).toEqual({ seq: 1, kind: "correct" });
    t.act("reveal"); expect(t.tv().cue).toEqual({ seq: 1, kind: "correct" });
    t.act("incorrect"); expect(t.tv().cue).toEqual({ seq: 2, kind: "wrong" });
    const charades = turn("charades");
    charades.act("skip"); expect(charades.tv().cue).toBeNull();
    const hl = turn("higher_lower","RED");
    const [a,b] = comparisons[0].items;
    hl.act(b[1] > a[1] ? "lower" : "higher"); expect(hl.tv().cue?.kind).toBe("wrong");
  });

  it("keeps all four Connection clues public and advances between adjudicated sets", () => {
    const t = turn("the_connection","YELLOW");
    const first = t.tv().items;
    expect(first).toHaveLength(4);
    expect(JSON.stringify(t.tv())).not.toContain(t.phone().clue!);
    t.act("reveal"); expect(t.tv().reveal).toBe(t.phone().clue);
    t.act("correct");
    expect(t.tv().items).not.toEqual(first);
    expect(t.tv().reveal).toBeNull();
    t.act("correct"); expect(t.s.score).toBe(2);
  });

  it.each(tiers)("uses distinct opaque photo files for all authorized crops and the reveal (%s)", tier => {
    const t = turn("zoomed_in",tier);
    const max = {GREEN:3,YELLOW:2,RED:1}[tier];
    const srcs = [t.tv().image!.src];
    for (let i=1;i<max;i++) { t.act("next"); srcs.push(t.tv().image!.src); }
    expect(() => t.act("next")).toThrow();
    expect(JSON.stringify(t.tv())).not.toContain(t.phone().clue!);
    t.act("reveal"); srcs.push(t.tv().image!.src);
    expect(new Set(srcs).size).toBe(max+1);
    expect(srcs.every(src => /^\/assets\/crops\/[a-f0-9]{20}\.webp$/.test(src))).toBe(true);
    expect(t.tv().reveal).toBe(t.phone().clue);
  });

  it.each(tiers)("draws Zoomed In photos from the pool for the landing tier (%s)", tier => {
    const rng = new Rng(7);
    const levels = new Set<string>();
    for (let i = 0; i < 600; i++) {
      const s = drawChallenge(tier, { teamCount: 2 }, newChallengeHistory(), rng);
      if (s.id === "zoomed_in") levels.add(photos[s.pack].level);
    }
    expect([...levels]).toEqual([tier === "RED" ? "hard" : "easy"]);
  });

  it("works through the whole hard pool before repeating a Red photo", () => {
    const rng = new Rng(3);
    const history = newChallengeHistory();
    const hard = photos.flatMap((p, i) => p.level === "hard" ? [i] : []);
    const seen: number[] = [];
    while (seen.length < hard.length) {
      history.recent = [];
      const s = drawChallenge("RED", { teamCount: 2 }, history, rng);
      if (s.id === "zoomed_in") seen.push(s.pack);
    }
    expect(new Set(seen).size).toBe(hard.length);
  });

  it("runs verbal estimation, auction and alternating battle without guest clients", () => {
    const closest = turn("closest_wins");
    const question = closest.tv().prompt;
    expect(closest.tv().reveal).toBeNull();
    closest.act("reveal"); expect(closest.tv().reveal).toBe(closest.phone().clue);
    closest.act("tiebreak"); expect(closest.tv().prompt).not.toBe(question); expect(closest.tv().reveal).toBeNull();

    const auction = turn("the_auction","RED");
    expect(auction.tv().durationSeconds).toBe(20);
    auction.act("active-bid",6); expect(() => auction.act("opponent-bid",5)).toThrow();
    auction.act("opponent-bid",7); expect(auction.act("deliver").resetTimer).toBe(true);
    auction.act("correct"); expect(auction.tv().progress).toContain("Opponent delivering · 1 / 7");

    const battle = turn("category_battle","YELLOW");
    expect(battle.tv().durationSeconds).toBe(4);
    expect(battle.act("next").resetTimer).toBe(true); expect(battle.tv().progress).toContain("Opponent to answer");
    battle.act("next"); expect(battle.tv().progress).toContain("Active team to answer");
  });

  it.each(tiers)("uses factual Higher or Lower, promotes B after each reveal and enforces the streak (%s)", tier => {
    const streak = {GREEN:3,YELLOW:5,RED:7}[tier];
    for (const [i,pack] of comparisons.entries()) {
      const t = turn("higher_lower",tier,i);
      for (let n=0;n<streak;n++) {
        const [a,b] = pack.items.slice(n,n+2);
        expect(t.tv().items[1]).toContain(a[0]);
        expect(t.tv().items[2]).toBe(b[0]+" · ?");
        expect(t.tv().reveal).toBeNull();
        const guess = b[1]>a[1] ? "higher" : "lower";
        t.act(guess);
        if (n+1 < streak) {
          // A right call moves straight on: B is now the baseline with its value showing.
          expect(t.tv().previous).toContain("Correct");
          expect(t.tv().items[1]).toContain(b[0]);
          expect(t.tv().items[2]).toContain("?");
        } else {
          expect(t.tv().reveal).toContain("Correct");
          expect(t.tv().items[2]).not.toContain("?");
        }
      }
      expect(t.s.done).toBe(true);
      expect(t.s.score).toBe(streak);
      expect(t.phone().controls).toEqual([]);
      expect(t.phone().suggested).toBe("SUCCESS");
    }
    const wrongTurn = turn("higher_lower",tier);
    wrongTurn.act("lower");
    expect(wrongTurn.tv().reveal).toContain("Wrong");
    expect(wrongTurn.phone().suggested).toBe("FAILURE");
    expect(wrongTurn.phone().controls).toEqual([]);
  });
});
