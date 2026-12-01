import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ChallengeAction, ChallengeControl, ChallengeId, ChallengePrivate, ChallengeView } from "../shared/challenge";
import type { Tier } from "../shared/renderer-contract";
import { auctionCategories, battleCategories, chainPhrases, chainWords, charades, comparisons, connections, estimates, photos, quickfire, spectra, taboo, trivia } from "./challenge-packs";
import { Rng } from "./rng";

interface Level { goal: string; target: number; seconds: number | null }
interface Format {
  name: string; rules: string; levels: Record<Tier, Level>; packs: number;
  needsPartner?: boolean; needsOpponent?: boolean;
}
function levels(targets: number[], seconds: (number | null)[], goal: (target: number, i: number) => string): Record<Tier, Level> {
  const tiers: Tier[] = ["GREEN", "YELLOW", "RED"];
  return Object.fromEntries(tiers.map((t,i) => [t,{ target:targets[i], seconds:seconds[i], goal:goal(targets[i],i) }])) as Record<Tier, Level>;
}
const untimed = [null,null,null];
export const challengeFormats: Record<ChallengeId, Format> = {
  same_brain: { name:"Same Brain", rules:"Two teammates say a word together on three. Link your last two words and try again until you match.", needsPartner:true, packs:1,
    levels:levels([7,5,3],untimed,n => `Match within ${n} attempts`) },
  wavelength: { name:"Wavelength", rules:"One clue-giver sees a secret point and gives an example. Their teammates agree on a number from 0 to 100.", needsPartner:true, packs:spectra.length,
    levels:levels([25,15,8],untimed,n => `Guess within ${n} points of the target`) },
  quickfire: { name:"Quickfire", rules:"Name distinct things in the category aloud before the countdown ends.", packs:quickfire.length,
    levels:levels([3,3,5],[10,5,5],n => `Give ${n} valid answers`) },
  word_chain: { name:"Word Chain", rules:"Complete the chain. Each adjacent pair forms a familiar phrase or compound word.", packs:chainPhrases.length,
    levels:levels([3,5,7],[45,45,45],n => `Find all ${n} connections`) },
  charades: { name:"Charades", rules:"One teammate silently acts out each private prompt. The others guess aloud.", needsPartner:true, packs:charades.length,
    levels:levels([3,5,5],[60,45,30],n => `Guess ${n} words`) },
  taboo: { name:"Taboo", rules:"Describe each secret target without saying it, its forbidden words or their obvious variants.", needsPartner:true, packs:taboo.length,
    levels:levels([3,3,4],[60,45,45],(n,i) => `Guess ${n} targets · ${[2,3,5][i]} forbidden words per card`) },
  trivia: { name:"Trivia", rules:"Answer each question aloud. The host can accept equivalent answers and reveal the solution.", packs:trivia.length,
    levels:levels([2,2,3],untimed,(_,i) => i === 2 ? "Get 3 right in a row. One miss ends it" : "Answer 2 of 3 correctly") },
  zoomed_in: { name:"Zoomed In", rules:"Identify the subject of the cropped photograph. Say your guess before the host shows the answer.", packs:photos.length,
    levels:levels([3,2,1],untimed,n => n === 1 ? "Identify it from the first crop" : `Identify it within ${n} crops`) },
  the_connection: { name:"The Connection", rules:"Find what links the four clues in each set. Explain the connection aloud.", packs:connections.length,
    levels:levels([1,2,2],[30,45,45],n => n === 1 ? "Solve one set" : "Solve both sets") },
  closest_wins: { name:"Closest Wins", rules:"All teams write an estimate on paper. Reveal together. The smallest absolute error wins; break a tie for first with a fresh question.", packs:estimates.length, needsOpponent:true,
    levels:levels([1,1,1],untimed,() => "The active team must be closest") },
  the_auction: { name:"The Auction", rules:"Two teams bid how many examples they can name. The high bidder must deliver. The active team wins by meeting its bid or seeing its rival fall short.", packs:auctionCategories.length, needsOpponent:true,
    levels:levels([0,0,0],[30,30,20],() => "Win the auction challenge") },
  category_battle: { name:"Category Battle", rules:"Two teams alternate distinct examples. Hesitating, repeating or giving an invalid answer loses. After 90 seconds the host can break a tie or void.", packs:battleCategories.length, needsOpponent:true,
    levels:levels([5,4,3],[5,4,3],n => `Outlast the opponent · ${n}s per answer`) },
  higher_lower: { name:"Higher or Lower", rules:"Compare two real-world facts measured on the same basis. Say higher or lower. A wrong guess ends the streak.", packs:comparisons.length,
    levels:levels([3,5,7],untimed,n => `Get ${n} consecutive comparisons right`) },
};

const ids = Object.keys(challengeFormats) as ChallengeId[];
export const challengePackCount = ids.reduce((sum,id) => sum + challengeFormats[id].packs,0);
export interface ChallengeHistory {
  recent: ChallengeId[];
  used: Partial<Record<ChallengeId,number[]>>;
}
export function newChallengeHistory(): ChallengeHistory { return { recent:[], used:{} }; }

export interface ChallengeSession {
  id: ChallengeId; tier: Tier; pack: number;
  index: number; priorQuestions: number; score: number; revealed: boolean; scored: boolean; done: boolean;
  target: number | null; guess: number | null; bid: number;
  side: "Active team" | "Opponent"; delivering: boolean; call: "higher" | "lower" | null;
  previous?: string | null;
  cue?: { seq: number; kind: "correct" | "wrong" };
}
function photoAvailable(index: number) {
  return photos[index].files.every(file => existsSync(fileURLToPath(new URL(`../public/assets/crops/${file}.webp`, import.meta.url))));
}
// Zoomed In keeps two photo pools: Red draws the hard close-ups, Green and Yellow the easier ones.
// If a tier's pool has no usable photos, any available photo keeps the turn playable.
function availablePacks(id: ChallengeId, tier?: Tier) {
  const all = Array.from({length:challengeFormats[id].packs}, (_,i) => i).filter(i => id !== "zoomed_in" || photoAvailable(i));
  if (id !== "zoomed_in" || !tier) return all;
  const level = tier === "RED" ? "hard" : "easy";
  const pool = all.filter(i => photos[i].level === level);
  return pool.length ? pool : all;
}
function choosePack(id: ChallengeId, history: ChallengeHistory, rng: Rng, tier?: Tier) {
  const available = availablePacks(id, tier);
  if (!available.length) throw Error("This challenge has no available packs.");
  let used = history.used[id] ?? [];
  let choices = available.filter(i => !used.includes(i));
  if (!choices.length) {
    choices = available.filter(i => i !== used.at(-1));
    if (!choices.length) choices = available;
    // Reshuffle only this pool; keep the other pool's history.
    used = used.filter(i => !available.includes(i));
  }
  const pack = rng.pick(choices);
  history.used[id] = [...used, pack];
  return pack;
}
export function drawChallenge(tier: Tier, group: { teamCount:number; memberCount?:number }, history: ChallengeHistory, rng: Rng): ChallengeSession {
  const available = ids.filter(id => {
    const f = challengeFormats[id];
    return (!f.needsPartner || group.memberCount !== 1) && (!f.needsOpponent || group.teamCount >= 2) && availablePacks(id, tier).length > 0;
  });
  let pool = available.filter(id => !history.recent.includes(id));
  if (!pool.length) {
    const oldest = available.reduce((a,b) => history.recent.lastIndexOf(a) < history.recent.lastIndexOf(b) ? a : b);
    pool = [oldest];
  }
  const id = rng.pick(pool);
  history.recent = [...history.recent,id].slice(-6);
  return createChallenge(id,tier,choosePack(id,history,rng,tier),rng);
}
export function createChallenge(id: ChallengeId, tier: Tier, pack: number, rng: Rng): ChallengeSession {
  return { id,tier,pack,index:0,priorQuestions:0,score:0,revealed:false,scored:false,done:false, target:id === "wavelength" ? rng.int(0,100) : null,
    guess:null,bid:0,side:"Active team",delivering:false,call:null,previous:null };
}
const difficultyIndex = (tier:Tier) => ({ GREEN:0, YELLOW:1, RED:2 })[tier];
const num = (n: number) => n.toLocaleString("en-US",{maximumFractionDigits:6});
const linkWords = (s: ChallengeSession) => chainWords(chainPhrases[s.pack]).slice(0,challengeFormats.word_chain.levels[s.tier].target + 1);
const correct = {action:"correct",label:"Correct"};
const wrong = {action:"incorrect",label:"Wrong"};
const reveal = {action:"reveal",label:"Show answer on TV"};
// One tap per question: Correct or Wrong scores it and moves straight on.
const answerControls = (s: ChallengeSession): ChallengeControl[] => s.done ? [] : [correct, wrong, ...(!s.revealed ? [reveal] : [])];
function controlsFor(s: ChallengeSession): ChallengeControl[] {
  const {id,pack,tier,index} = s;
  if (id === "trivia" || id === "the_connection") return answerControls(s);
  if (id === "closest_wins") return s.revealed ? [{action:"tiebreak",label:"Fresh tie-breaker"}] : [reveal];
  if (s.done) return [];
  switch (id) {
    case "same_brain": return [{action:"match",label:"Match"}, {action:"next",label:index+1 === challengeFormats[id].levels[tier].target ? "Last attempt missed" : "Next attempt"}];
    case "wavelength": return [{action:"guess",label:"Team's number (locks in and reveals)",input:"number",min:0,max:100}];
    case "quickfire": return [{action:"correct",label:"Count valid answer"}];
    case "word_chain": return [{action:"next",label:"Reveal next word"}];
    case "charades": return [correct,{action:"skip",label:"Skip word"}];
    case "taboo": return [correct,{action:"skip",label:"Forbidden / skip"}];
    case "zoomed_in": return [...(index + 1 < challengeFormats[id].levels[tier].target ? [{action:"next",label:"Widen crop"}] : []), reveal];
    case "the_auction": return s.delivering ? [{action:"correct",label:"Count valid answer"}] : [
      ...(["active-bid","opponent-bid"] as const).map((action) => ({action,label:action === "active-bid" ? "Active team's bid" : "Opponent's bid",input:"number" as const,min:s.bid+1})),
      ...(s.bid ? [{action:"deliver",label:"Start high bidder's timer"}] : []),
    ];
    case "category_battle": return [{action:"next",label:"Valid answer · switch team"}];
    case "higher_lower": return s.call === null ? [{action:"higher",label:"Higher"},{action:"lower",label:"Lower"}] : [{action:"next",label:"Next comparison"}];
  }
}
function describe(s: ChallengeSession): { view: ChallengeView; clue:string|null; notes:string|null } {
  const { id, pack, tier, index, score } = s;
  const f = challengeFormats[id];
  const { goal, target, seconds } = f.levels[tier];
  const view: ChallengeView = {id,name:f.name,rules:f.rules,goal,prompt:"",items:[],progress:"",reveal:null,image:null,durationSeconds:seconds,scale:null,previous:null,cue:s.cue ?? null};
  let clue: string | null = null;
  let notes: string | null = null;
  switch (id) {
    case "same_brain":
      view.prompt = index === 0 ? "Say any word together on three." : "Find a word that connects your last two answers.";
      view.progress = `Attempt ${index+1} of ${target}`;
      if (s.done) view.reveal = score ? "It's a match!" : "All attempts used.";
      break;
    case "wavelength": {
      const [left,right] = spectra[pack];
      view.prompt = "Where does the clue belong on this scale?";
      view.scale = {left,right,guess:s.guess,target:s.revealed ? s.target : null};
      clue = `${s.target} on the scale from ${left} (0) to ${right} (100)`;
      notes = "Show only the clue-giver the target. Entering the team's number reveals the target on the TV.";
      if (s.guess !== null) view.progress = `Team guess: ${s.guess}`;
      if (s.revealed) view.reveal = `Target ${s.target} · distance ${Math.abs(s.target! - s.guess!)} · tolerance ±${target}`;
      break;
    }
    case "quickfire":
      view.prompt = quickfire[pack]; view.progress = `${score} / ${target} valid answers`; break;
    case "word_chain": {
      const words = linkWords(s);
      view.prompt = "Which words complete the chain?";
      view.items = words.map((w,i) => i <= index ? w : w.charAt(0)+"…");
      view.progress = `${index} / ${target} connections revealed`;
      clue = words.join(" → "); break;
    }
    case "charades":
    case "taboo": {
      view.prompt = id === "charades" ? "Watch your teammate. Name what they're acting out." : "Listen to the clues. Guess the hidden word.";
      view.progress = `${score} / ${target} guessed`;
      if (s.done) view.progress += score >= target ? " · target reached" : " · pack exhausted";
      else if (id === "charades") clue = charades[pack][index];
      else {
        const [word,...banned] = taboo[pack][index];
        clue = `${word}\nForbidden: ${banned.slice(0,[2,3,5][difficultyIndex(tier)]).join(", ")}`;
      }
      break;
    }
    case "trivia":
    case "the_connection": {
      if (id === "trivia") {
        const card = trivia[pack][tier][index];
        view.prompt = card.question;
        view.items = card.options ?? [];
        clue = card.answer; notes = card.alternatives ? `Also accept: ${card.alternatives}` : null;
        view.progress = `Question ${s.priorQuestions+index+1} · ${score} / ${target}${tier === "RED" ? " in a row" : " correct"}`;
        if (s.done) view.progress += score >= target ? (tier === "RED" ? " · streak complete" : " · target reached")
          : (tier === "RED" ? " · streak broken" : " · too many misses");
      } else {
        const set = connections[pack][tier][index];
        view.prompt = "What connects these four clues?";
        view.items = set.words; clue = set.answer; notes = "Allow a well-explained alternative connecting all four.";
        view.progress = `Set ${index+1} of ${target} · ${score} solved`;
      }
      if (s.revealed) view.reveal = clue;
      view.previous = s.previous ?? null;
      break;
    }
    case "zoomed_in": {
      const photo = photos[pack];
      view.prompt = "What is in the photograph?";
      view.image = {src:`/assets/crops/${photo.files[s.revealed ? 3 : index]}.webp`,scale:1,focusX:50,focusY:50};
      view.progress = `Crop ${index+1} of ${target}`; clue = photo.answer;
      if (s.revealed) view.reveal = clue;
      break;
    }
    case "closest_wins": {
      const item = estimates[pack][tier];
      view.prompt = item.question; view.progress = "Write one number per team, then show your guesses together.";
      clue = `${num(item.answer)} ${item.unit}`; notes = item.basis;
      if (s.revealed) view.reveal = clue;
      break;
    }
    case "the_auction":
      view.prompt = auctionCategories[pack][tier];
      view.durationSeconds = s.delivering ? seconds : 20;
      view.progress = s.delivering ? `${s.side} delivering · ${score} / ${s.bid} named` : s.bid ? `High bid: ${s.bid} · ${s.side}` : "Bidding is open";
      notes = "Record each higher bid. Start delivery when the other side calls it.";
      break;
    case "category_battle":
      view.prompt = battleCategories[pack][tier]; view.progress = `${s.side} to answer · ${index} valid answers`;
      notes = "Switch sides to restart the per-answer clock. Judge a repeat, hesitation or invalid answer manually.";
      break;
    case "higher_lower": {
      const round = comparisons[pack];
      const [a,b] = round.items.slice(index,index+2);
      view.prompt = `Is ${b[0]} higher or lower?`;
      view.items = [round.basis, `${a[0]} · ${num(a[1])} ${round.unit}`, `${b[0]} · ${s.call === null ? "?" : num(b[1]) + " " + round.unit}`];
      view.progress = `${score} / ${target} consecutive`;
      clue = `${b[0]}: ${num(b[1])} ${round.unit}`; notes = round.source;
      if (s.call) view.reveal = `Team called ${s.call} · ${(b[1]>a[1]) === (s.call === "higher") ? "Correct" : "Wrong"}`;
      view.previous = s.previous ?? null;
      break;
    }
  }
  return {view,clue,notes};
}
export function challengePublic(s: ChallengeSession): ChallengeView { return describe(s).view; }
export function challengePrivate(s: ChallengeSession, timerExpired = false): ChallengePrivate {
  const {clue,notes} = describe(s);
  return {clue,notes,controls:controlsFor(s),suggested:suggestion(s,timerExpired)};
}
// Reads the counters the host has already tapped. Formats the counters can't settle
// (Word Chain, Zoomed In, Closest Wins, Category Battle) return null.
function suggestion(s: ChallengeSession, expired: boolean): ChallengePrivate["suggested"] {
  const {target} = challengeFormats[s.id].levels[s.tier];
  const verdict = (ok: boolean) => ok ? "SUCCESS" as const : "FAILURE" as const;
  switch (s.id) {
    case "same_brain": case "trivia": case "the_connection": case "higher_lower":
      return s.done ? verdict(s.score >= (s.id === "same_brain" ? 1 : target)) : s.id === "the_connection" && expired ? "FAILURE" : null;
    case "wavelength": return s.revealed && s.guess !== null && s.target !== null ? verdict(Math.abs(s.target - s.guess) <= target) : null;
    case "quickfire": case "charades": case "taboo": return s.score >= target ? "SUCCESS" : expired ? "FAILURE" : null;
    case "the_auction": {
      if (!s.delivering) return null;
      const active = s.side === "Active team";
      if (s.score >= s.bid) return verdict(active);
      return expired ? verdict(!active) : null;
    }
    default: return null;
  }
}

export function applyChallengeAction(s: ChallengeSession, payload: ChallengeAction, history?: ChallengeHistory, rng?: Rng) {
  const control = controlsFor(s).find(c => c.action === payload.action);
  if (!control) throw Error("That control is unavailable for this challenge.");
  const value = payload.value;
  if (control.input === "number" && (typeof value !== "number" || !Number.isSafeInteger(value) || value < (control.min ?? 0) || value > (control.max ?? Number.MAX_SAFE_INTEGER))) throw Error("Enter a valid whole number.");
  const {id,pack,tier} = s;
  const {target} = challengeFormats[id].levels[tier];
  let resetTimer = false;
  switch (control.action) {
    case "match": s.done = true; s.score = 1; break;
    case "guess": s.guess = value!; s.revealed = true; s.done = true; break;
    case "reveal":
      s.revealed = true;
      if (id === "wavelength" || id === "zoomed_in") s.done = true;
      break;
    case "tiebreak":
      if (!history || !rng) throw Error("A new question needs the room's draw history.");
      s.pack = choosePack("closest_wins",history,rng,tier); s.revealed = false; break;
    case "higher":
    case "lower": {
      const round = comparisons[pack];
      const [a,b] = round.items.slice(s.index,s.index+2);
      s.call = control.action;
      if ((b[1] > a[1]) === (s.call === "higher")) s.score++;
      else { s.score = 0; s.done = true; }
      if (s.score === target) s.done = true;
      // A right call moves straight to the next comparison; B becomes the new baseline.
      if (!s.done) { s.previous = `${b[0]}: ${num(b[1])} ${round.unit} · Correct`; s.index++; s.call = null; }
      break;
    }
    case "active-bid":
    case "opponent-bid":
      s.bid = value!; s.side = control.action === "active-bid" ? "Active team" : "Opponent"; break;
    case "deliver": s.delivering = true; resetTimer = true; break;
    case "next":
      if (id === "same_brain" && s.index+1 === target) { s.done = true; break; }
      s.index++;
      s.scored = false; s.revealed = false; s.call = null;
      if (id === "word_chain") s.done = s.index === target;
      if (id === "category_battle") { s.side = s.side === "Active team" ? "Opponent" : "Active team"; resetTimer = true; }
      break;
    case "correct":
    case "incorrect":
    case "skip":
      if (control.action === "correct") s.score++;
      if (id === "charades" || id === "taboo") {
        s.index++;
        s.done = s.score >= target;
        if (!s.done && s.index === (id === "charades" ? charades[pack] : taboo[pack]).length) {
          if (!history || !rng) throw Error("A new word needs the room's draw history.");
          s.pack = choosePack(id,history,rng,tier);
          s.index = 0;
        }
      } else if (id === "trivia" || id === "the_connection") {
        const answer = id === "trivia" ? trivia[pack][tier][s.index].answer : connections[pack][tier][s.index].answer;
        s.previous = `${control.action === "correct" ? "Correct" : "Wrong"} · ${answer}`;
        s.scored = true;
        const rounds = (id === "trivia" ? trivia[pack][tier] : connections[pack][tier]).length;
        const misses = s.index + 1 - s.score;
        // Trivia ends as soon as the result is decided: Red on its first miss, Green and Yellow
        // once two answers are right or a pass is no longer possible. The host still presses Pass or Fail.
        s.done = id === "trivia"
          ? s.score >= target || (tier === "RED" ? misses > 0 : misses > rounds - target) || s.index === rounds - 1
          : s.index === rounds - 1;
        // Finished: show the last answer. Otherwise go straight to the next question.
        if (s.done) s.revealed = true;
        else { s.index++; s.scored = false; s.revealed = false; }
      } else s.done = s.score >= (id === "the_auction" ? s.bid : target);
      break;
  }
  const kind = cueFor(s, control.action, value);
  if (kind) s.cue = { seq: (s.cue?.seq ?? 0) + 1, kind };
  return {resetTimer};
}
function cueFor(s: ChallengeSession, action: string, value?: number): "correct" | "wrong" | null {
  switch (action) {
    case "correct": case "match": return "correct";
    case "incorrect": return "wrong";
    // A wrong call resets the streak to 0; any right call leaves it above 0.
    case "higher": case "lower": return s.score > 0 ? "correct" : "wrong";
    case "guess": return Math.abs((s.target ?? 0) - (value ?? 0)) <= challengeFormats[s.id].levels[s.tier].target ? "correct" : "wrong";
    case "next": return s.id === "same_brain" ? "wrong" : s.id === "category_battle" ? "correct" : null;
    default: return null;
  }
}

export function validateChallenges(): string[] {
  const errors: string[] = [];
  const check = (ok: unknown, message: string) => { if (!ok) errors.push(message); };
  check(ids.length === 13, "Expected all thirteen approved formats.");
  check(challengePackCount >= 60, "Expected at least sixty complete packs.");
  const tiers: Tier[] = ["GREEN","YELLOW","RED"];
  for (const id of ids) {
    const f = challengeFormats[id];
    check(f.name && f.rules && f.packs >= (id === "same_brain" ? 1 : 5), "Incomplete format: "+id);
    for (const tier of tiers) {
      const v = f.levels[tier];
      check(v.goal && Number.isInteger(v.target) && v.target >= 0 && (v.seconds === null || v.seconds > 0), "Invalid difficulty: "+id+" / "+tier);
      for (let i=0; i<f.packs; i++) {
        try {
          const session = createChallenge(id,tier,i,new Rng(1));
          const view = challengePublic(session);
          check(view.prompt && challengePrivate(session).controls.length > 0, `Unplayable ${id} pack ${i}, ${tier}`);
        } catch (error) { errors.push(`Unplayable ${id} pack ${i}: ${error}`); }
      }
    }
  }
  for (const phrases of chainPhrases) {
    try { check(chainWords(phrases).length >= 8, "Word chains need seven reviewed adjacent pairs."); }
    catch (error) { errors.push(String(error)); }
  }
  for (const pack of charades) check(pack.length >= 5 && new Set(pack).size === pack.length && pack.every(Boolean), "Incomplete charades pack.");
  for (const pack of taboo) check(pack.length >= 4 && pack.every(card => card.length === 6 && new Set(card).size === 6 && card.every(Boolean)), "Each Taboo card needs five distinct forbidden words.");
  for (const tier of tiers) {
    for (const pack of trivia) check(pack[tier].length >= 3 && pack[tier].every(q => q.question && q.answer && (tier === "GREEN" ? q.options?.includes(q.answer) && new Set(q.options).size >= 3 : !q.options)), "Invalid trivia question or options.");
    for (const pack of connections) check(pack[tier].length >= challengeFormats.the_connection.levels[tier].target && pack[tier].every(set => set.answer && set.words.length === 4 && new Set(set.words).size === 4), "Incomplete Connection set.");
    for (const pack of estimates) check(pack[tier].question && Number.isFinite(pack[tier].answer) && pack[tier].unit && pack[tier].basis, "An estimate needs a numeric answer, unit and basis.");
  }
  check(photos.some(p => p.level === "easy") && photos.some(p => p.level === "hard"), "Zoomed In needs an easy and a hard photo pool.");
  for (const [i,p] of photos.entries()) check((p.level === "easy" || p.level === "hard") && p.answer && p.credit && p.files.length === 4 && new Set(p.files).size === 4 && p.files.every(file => /^[a-f0-9]{20}$/.test(file)) && photoAvailable(i), "Zoomed In needs three local crops and a separate full photograph.");
  for (const pack of comparisons) check(pack.basis && pack.unit && pack.source && pack.items.length >= 8 &&
    new Set(pack.items.map(([,v]) => v)).size === pack.items.length && pack.items.every(([item,value]) => item && Number.isFinite(value)),
    "Higher or Lower needs eight or more distinct values measured on a common, sourced basis.");
  return errors;
}
