# Asset notes

The original island backdrop, pawn portraits and interface artwork were generated on 1 December 2026 with **GPT Image 2.6** in Figma Weave
(84 Weave credits), then cropped, resized and converted to WebP.

Visual direction: sunny toy world. Soft plush characters, floating grassy islands, candy colours,
chunky rounded 3D forms. Inspired by the *feel* of modern party games; every prompt specified
"not based on any existing game or franchise", and no existing characters, places or logos are used.

## Files

| Path | What | Size |
| --- | --- | --- |
| `bg/phone.webp` | Phone background: sky, clouds, small islands at the bottom | 900x1600 |
| `pawns/<colour>.webp` | 8 plush climbers: lime Frog, flame Dragon, gold Chick, sky Penguin, violet Cat, bubblegum Axolotl, tangerine Tiger, mint Bunny | 256px tall |
| `formats/<id>.webp` | One badge per approved challenge format, shown on the TV brief and host console. `higher_lower` reuses the original arcade icon; the other 12 were generated as one sheet so the set matches | 256px square |
| `ui/logo.webp` | "The Climb" wordmark | 680px wide |
| `ui/hero.webp` | Home page hero: all 8 climbers racing up a hill to the crown (generated with the 8 pawns as reference images) | 1120x630 |
| `ui/die.webp`, `ui/trophy.webp` | Toy die, crown on cushion | 256 / 320px |
| `ui/card-green.webp`, `ui/card-yellow.webp`, `ui/card-red.webp` | Matching forfeit card backs (leaf, diamond, triangle), generated together as one set at TV resolution | 480px wide |

Refinement pass (1 December 2026, 56 further Weave credits, then 80 for the hard Zoomed In pool): card backs, format badges and the Zoomed In photographs, all with GPT Image 2.6.

## Size budget

Each image is sized to its largest on-screen use (a 4K TV or a 3x phone) and encoded once as WebP: photographs at quality 74 to 76, artwork with transparency at 82. Re-encode from the original renders rather than from these files where possible. The biome bake script writes at 0.76 for the same reason.

## Prompt pattern

- Characters: "Original plush toy character for a cozy party board game: a chubby <ANIMAL>, <COLOUR> (<HEX>) fuzzy fur, cream belly, <one accessory>, big friendly glossy eyes, small stubby arms and feet, <pose>. Stylized 3D render, soft fuzzy plush material with visible fibres, chunky rounded proportions, warm soft studio light, subtle rim light. Full body, front three-quarter view, centred, isolated on a transparent background, no ground, no shadow, no text, no logos, not based on any existing game or franchise."
- Icons: "Game icon: <object>. Stylized 3D toy render, soft clay and candy materials, saturated colours, warm light, bold readable silhouette at small sizes. Centred, isolated on a transparent background, no shadow, no text, no logos."
- Card backs: three cards in one render, front-facing, thick cream rounded border, coloured panel with a repeating cream pattern and an embossed medallion, glossy clay finish, transparent background.
- Format badges: one 4x3 sprite sheet with wide gaps, glossy clay toy style, same camera angle and lighting, transparent background; sliced and squared locally.

## Challenge photographs and fallbacks

Zoomed In uses colour studio photographs generated for this game, in two pools:

- **Easy (Green and Yellow):** strawberry, pineapple, tennis ball, brass dallah, peacock feather. First crop about 20% of the frame.
- **Hard (Red only):** golf ball, kiwi, bubble wrap, kitchen sponge, cheese grater, zip, toothbrush, sesame bun, pine cone, dates. Shot at 3840x2160 so the first crop can be 7 to 10% of the frame (chosen on a misleading texture) and stay sharp.

Each subject has three crops cut from its one photograph, tightest first, plus a 1024x768 reveal. File names are random so the public image URL never names the answer.

The interface preserves text or simple visual fallbacks when artwork fails. A missing challenge photograph can be replaced by the host. The Three.js scene uses original geometry in `client/src/world/` and falls back to the same board in 2D.

The seven images in `biomes/` are local renders of the playable scenery. The map renderer uses the corresponding orthographic camera to place live team markers and colored tiles. Rebuild these images and camera projections with `npm run bake:maps` after changing the world. This requires Chromium through Playwright or `CHROMIUM_PATH`.

## Sound effects

`sfx/*.mp3` are short cues generated on 1 December 2026 with Weave's CassetteAI sound-effects model (28 credits), briefed as soft and warm with no buzzers or horns: dice, challenge start, countdown tick, time's-up bell, correct, pass, fail, win, and the host soundboard's drumroll, applause and aww. Each is trimmed, faded, levelled to about -25 dB RMS with a -6 dB peak ceiling, and encoded as 96 kbps mono MP3 (232 KB in total).

Three generated cues were rejected: the wrong-answer sound was harsh, the card flip and the crowd "ooh" were too faint to use. The wrong answer and card flip are soft tones synthesised in `client/src/state/audio.ts`, which also covers any file that fails to load. Everything plays through one master volume the host sets from the phone.

