# The Climb

The Climb is a local party game for teams around a shared screen. One host enters physical die rolls on a phone, runs verbal challenges and operates the forfeit decks. Each team has one pawn. The first pawn to reach the summit wins.

## Game night

Install Node.js 22 and npm. From the checkout, run the following commands.

```sh
npm ci
npm run game-night
```

1. Open the printed **TV display** address on the big screen, or open `http://localhost:3000/tv` on a laptop connected to the TV. Keep the server running.
2. Put the host phone on the same Wi-Fi and scan the TV’s one-time pairing QR. The host can also select **Open host on this laptop** and keep that tab on a private display.
3. Add at least two teams, choose their mascots and arrange the turn order. Each team can have any number of people. Optional headcounts help select suitable challenges. Review the card list, disable any unavailable tasks and start the race.
4. Roll a physical six-sided die. The host taps its number. On the colored landing tile, the host starts the challenge and judges the team’s verbal or physical response. Private clues appear on the controller.
5. A pass moves the team forward. A failure moves it backward, then opens the forfeit stack matching the **original die landing**. Green is one space, Yellow two and Red three. The host draws, completes, substitutes or waives the card, then advances to the next team. Skip leaves the pawn on its die landing. Replacing a challenge keeps its color.
6. Reaching or passing tile 48 by die or bonus wins immediately. Positions clamp to start and finish. Playtest defaults are 49 positions including start and finish, six biomes and host-adjudicated outcomes.

Bring a physical die, paper and pens. Check enabled card supplies on the controller before starting. Wings, personal questions, contact and photos are opt-in. The group handles any agreed group photo itself. The host may waive a task without additional movement.

## Pairing and recovery

The room code identifies the session. The pairing link gives the first host control and clears from the TV after use. Keep the host tab available. Refresh either display to resume with its own browser-tab credential. If Wi-Fi isolation prevents pairing, use the laptop host link before pairing, or connect both devices on a network that permits local connections. Allow inbound connections to TCP port 3000 on the server laptop.

`PUBLIC_URL` sets the address encoded in the host QR when the laptop has several network interfaces or runs behind a proxy. Set it to a phone-reachable origin, including the port. The local-host link always uses the current browser origin. `HOST` defaults to `0.0.0.0`; `PORT` defaults to `3000`.

The server saves rooms under `.climb-state/` using atomic local file replacement. Set `CLIMB_STATE_DIR` to choose a different private directory on persistent storage. Keep this directory private. Restarting with the same directory restores the game, undo checkpoints, current prompts, deck history and role credentials. Unused sessions expire after eight hours. Closing or clearing the only host tab can lose its controller credential. A fresh TV session in a new browser context starts a new room.

The host can pause, resume, undo the previous committed game action, correct a position, replace a broken challenge or waive a card. A timer reaching zero leaves the host in charge of the result. A missing TV animation acknowledgement cannot delay the game. The TV falls back to a 2D board if WebGL fails. Open `/tv?2d` to choose the map, `/tv?quality=low` for less demanding 3D, or `/world-check` to explore the six regions without opening a room. Select a biome and use **Walk the trail** to see its mascot animation. The live game follows the active team into that region, including on backward movement. The TV sound toggle enables its environmental audio. Reduced motion holds a steady pose and suppresses weather movement.

## Migration audit

| Area | Original implementation | Corrected implementation |
| --- | --- | --- |
| Controllers | Each player joined by phone, chose a pawn and marked ready | One paired host manages teams and turn order |
| Turn | Server rolled the die and arcade scores resolved turns | Host enters 1–6 and adjudicates an approved social game |
| Movement | 24 positions and two colors | 49 positions across six biomes with three tiers and signed score movement |
| Content | Touch arcade and phone voting | 13 social formats with tier-specific settings, private clues and local packs |
| Forfeits | Two decks of 13 | 9 Green, 8 Yellow and 9 Red, with consent, choice, waiver and ongoing effects |
| Privacy and recovery | Shared content endpoint and in-memory rooms | Explicit TV and host projections, single-use pairing, disk saves and action checkpoints |
| Presentation | Island art, toy pawns, sound, die and card animation | Existing visual components adapted to the host-led game and versioned renderer contract |

The server owns scoring, turn order, content and card selection. The host owns physical roll entry and adjudication. The renderer consumes the public board fixture, stable team IDs and movement commands. Private challenge packs and future draws stay on the server. The optional longer board is outside this build.

## Development and checks

```sh
npm ci
npm run dev
npm run validate:content
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Development runs Vite on port 5173 with Socket.IO and HTTP API traffic proxied to the Node server on port 3000. Open the Vite address with `/tv`. For an installed Chromium, set `CHROMIUM_PATH` and skip the browser installation. Build before the browser tests, which start the production server and create separate temporary room saves. On game night use the production build so the laptop serves only the built client and its local assets. The build also writes gzip copies of its scripts and styles, which the server sends to browsers that accept them, so the TV loads about a third of the bytes over Wi-Fi.

The unit suite covers the rules engine, tier content, deck behavior, hidden-answer projections and renderer adapter. Browser and transport tests exercise the normal host and TV routes, role credentials and recovery. Physical Wi-Fi, TV viewing distance and supplies still require a check in the actual venue.
