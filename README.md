# The Climb

Local multiplayer party game. All web: the TV opens a web page, every player uses their phone's browser. Nothing to install on the TV or phones.

- **Big screen:** `http://<laptop-ip>/tv` in the TV's browser (display only)
- **Players:** scan the QR code on the TV (`/join/CODE`)
- **Host:** the first phone to join. Host controls live on that phone (TV remotes can't drive a web page well)
- **Practice:** `/practice` runs any mini-game standalone on a phone

## Game night runbook

1. Laptop and TV on the **same Wi-Fi** as the phones. Laptop on power, sleep disabled.
2. On the laptop:
   ```bash
   npm install
   ```
   ```bash
   PORT=80 npm run game-night
   ```
   Port 80 means the TV only needs the IP, no `:3000`. macOS allows this without sudo. If it complains, drop `PORT=80` and use `:3000`.
3. The terminal prints `TV: open http://192.168.x.x/tv`. Type that into the TV browser once and **bookmark it**.
4. TV shows a room code and QR. Press OK on **Turn on sound**.
5. Host scans first (becomes 👑 host). Everyone else scans, picks a name and colour, taps **Ready**.
6. Host: **Host controls** tab, check Preflight, pick **Green only** or **Mixed**, tap **Start**.
7. Join one test phone before guests arrive.

### If something goes wrong

| Problem | Fix |
| --- | --- |
| Phone refreshed or dropped | Reopen the same link. Same pawn, same turn. Mid-mini-game it restarts |
| TV refreshed | Reload `/tv` in the same tab. It reclaims the room |
| Stuck mini-game | Host: **Restart mini-game** or **Skip mini-game** (skip never draws a forfeit) |
| Someone doesn't want a card | Host: **Skip this card**. Wax Strip always offers **No thanks** on the player's phone |
| Player's phone dead | Host: **Roll for X** or **Skip X's turn** |
| Host's phone dead | Host passes automatically to the next connected player after 30s |
| TV browser can't run it / Wi-Fi blocks phones | Open `/tv` on the laptop and AirPlay or HDMI it. Pass and Play: open `/join/CODE` in one laptop browser tab per player |
| TV board looks wrong | Add `?2d` to the TV URL to force the 2D board |
| Need a quick end-to-end check | Host → Show debug tools → **Everyone to tile 18**, then Force success |
| Bug report | Host → debug tools → **Download debug log** |

Server restart loses the room (in-memory by design). Create a new one from `/tv`.

## Development

```bash
npm run dev
```
Vite on `:5173` (open `/tv` and `/join` there), server on `:3000`.

```bash
npm test
```
Rules, content validation, renderer adapter (Vitest).

```bash
npm run test:e2e
```
Playwright: 3 phones + TV, success turn, Red failure with forfeit, refresh restore, winner screen.

`MIN_PLAYERS=1 npm run dev` lets you start with fewer phones while testing.

## Layout and ownership

```
shared/renderer-contract.ts   Frozen contract v1.0.0 (both owners)
shared/game-events.ts         Room snapshot + intents
shared/content-schema.ts      Zod schemas + content validation rules
content/*.json                13 mini-games, 26 forfeits, board, Majority Mind prompts
server/room.ts                Authoritative state machine (dice, selection, decks, timers)
server/index.ts               Express + Socket.IO, LAN serving
client/src/screen             Big screen page (display only)
client/src/phone              Phone page, host controls, practice page
client/src/minigames          13 mini-games + runner (countdown, timer, crash guard)
client/src/components         2D board fallback, WorldStage (renderer host), cards
client/src/state/world-adapter.ts  Snapshot → WorldViewModel + WorldCommands
client/src/world              GPT Astra only (currently a stub returning null → 2D board)
```

## For GPT Astra: renderer handoff

- Replace `client/src/world/index.ts`. Export `createChaosRenderer(): ChaosRenderer | null`.
- Import only `shared/renderer-contract.ts` and three/R3F. Assets go in `public/assets/world/` (`assetBaseUrl` is `/assets/world/`).
- **The big screen is a smart-TV browser.** Expect an older Chromium and a weak GPU. Default `quality` is `MEDIUM`; the TV URL can pass `?quality=low`. Keep the primitive fallback cheap and test with `?quality=low`.
- Mount has a 10s timeout. Throwing, rejecting, returning null, or a non-recoverable `WORLD_ERROR` switches to the 2D board. The room never stops.
- Command IDs are stable (`die-<turn>`, `move-<turn>`, `focus-<turn>`, `effect-<turn>-<attempt>`, `win-<id>-<turn>`). The adapter never re-sends an ID.
- On `MOVING`, `MOVE_PAWN` is dispatched **before** the snapshot whose `tileIndex` equals `to`. Treat an in-flight move's target as consistent with that snapshot rather than snapping mid-animation.
- The first snapshot after mount is applied without replaying animations.
- Timings are server-driven: rolling 1.9s, moving 0.5s + 380ms per step (120ms reduced motion). `COMMAND_COMPLETE` is logged but never awaited.
- `INTENT_ROLL` is ignored: the TV is display only and players roll on their phones.
- Adapter tests with a mock renderer: `tests/unit/world-adapter.test.ts`.

## Decisions and deviations from the PRD

- **TV is display-only; host is a phone.** PRD assumed a host laptop with mouse. The TV browser has only a remote, so the room auto-creates on `/tv` and host powers go to the first phone (transferable, auto-handoff after 30s offline).
- **Consent is enforced in software.** Any card tagged `PHYSICAL_CONTACT` (Wax Strip) shows *I agree* / *No thanks* on the player's phone. Declining draws a non-contact card from the same deck, with no penalty. Host skipping a card before the player accepts is logged as a skip, never as consent. Validation fails the build if a contact card lacks "only if you agree" wording.
- **Crown tile challenge:** the player reaching tile 23 still plays one last challenge (Red in Mixed, Green in Green-only), then wins regardless of the result.
- **Players not Ready at start** sit that game out.
- **Pausing during a mini-game** restarts it after resume (a running phone timer can't be frozen fairly). A phone refresh mid-game also restarts it.
- **Small copy edits to Proposed cards:** Dramatic Reading reads "this card", Emoji Face references the emoji shown on the TV, Hot Seat allows passing, Voice Actor clarified to "the next forfeit card anyone draws". Confirmed cards are verbatim.
- **Perfect Stop (Red)** hides the clock after 3s. Showing tenths for 7 seconds made the 0.25s tolerance trivial.
- **Runbook default:** PRD 5.1 says Mixed is default, 22.7 says start Green-only. The lobby defaults to Mixed per 5.1; the host picks on their phone. Recommend Green only for the first game.
- Audio is synthesised (WebAudio), no asset files. Font is Nunito, bundled, no runtime downloads.
- **Visual direction changed** from the PRD's "midnight chaos carnival" to a sunny toy world (plush characters, floating islands, candy colours) per the art references. All art is original and generated with GPT Image 2.6 in Figma Weave; see `public/assets/ASSET_NOTES.md`. Pawn colours now come with a character (lime Frog, flame Dragon, and so on). Tile tier is shown by emblem shape as well as colour.
- **2D board** is laid out along a winding path over the island backdrop (`TILE_POS` in `client/src/components/Board2D.tsx`). If Astra's 3D world needs matching tile positions, use those coordinates (percent of screen).
