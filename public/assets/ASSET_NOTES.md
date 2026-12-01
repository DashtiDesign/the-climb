# Asset notes

The original island backdrop, pawn portraits and interface artwork were generated on 1 December 2026 with **GPT Image 2.6** in Figma Weave
(84 Weave credits), then cropped, resized and converted to WebP.

Visual direction: sunny toy world. Soft plush characters, floating grassy islands, candy colours,
chunky rounded 3D forms. Inspired by the *feel* of modern party games; every prompt specified
"not based on any existing game or franchise", and no existing characters, places or logos are used.

## Files

| Path | What | Size |
| --- | --- | --- |
| `bg/board.webp` | Big-screen backdrop: floating island plateau, open meadow for the board path | 1920x1080 |
| `bg/phone.webp` | Phone background: sky, clouds, small islands at the bottom | 900x1600 |
| `pawns/<colour>.webp` | 8 plush climbers: lime Frog, flame Dragon, gold Chick, sky Penguin, violet Cat, bubblegum Axolotl, tangerine Tiger, mint Bunny | 360px tall |
| `board/green.webp`, `red.webp` | Board tiles with circle (Green) and triangle (Red) emblems, so tier is never colour-only | 300px wide |
| `board/start.webp`, `finish.webp` | Start pad with pennant, golden crown podium | 300px wide |
| `formats/<id>.webp` | One badge per approved challenge format, shown on the TV brief and host console. `higher_lower` reuses the original arcade icon; the other 12 were generated as one sheet so the set matches | 480px square |
| `ui/logo.webp` | "The Climb" wordmark | 900px wide |
| `ui/hero.webp` | Join and home hero: all 8 climbers racing up a hill to the crown (generated with the 8 pawns as reference images) | 1200x675 |
| `ui/die.webp`, `ui/trophy.webp` | Toy die, crown on cushion | 256 / 420px |
| `ui/card-green.webp`, `ui/card-yellow.webp`, `ui/card-red.webp` | Matching forfeit card backs (leaf, diamond, triangle), generated together as one set at TV resolution | 872px tall |

Refinement pass (1 December 2026, 56 further Weave credits): card backs, format badges and the Zoomed In photographs, all with GPT Image 2.6.

## Prompt pattern

- Characters: "Original plush toy character for a cozy party board game: a chubby <ANIMAL>, <COLOUR> (<HEX>) fuzzy fur, cream belly, <one accessory>, big friendly glossy eyes, small stubby arms and feet, <pose>. Stylized 3D render, soft fuzzy plush material with visible fibres, chunky rounded proportions, warm soft studio light, subtle rim light. Full body, front three-quarter view, centred, isolated on a transparent background, no ground, no shadow, no text, no logos, not based on any existing game or franchise."
- Icons: "Game icon: <object>. Stylized 3D toy render, soft clay and candy materials, saturated colours, warm light, bold readable silhouette at small sizes. Centred, isolated on a transparent background, no shadow, no text, no logos."
- Card backs: three cards in one render, front-facing, thick cream rounded border, coloured panel with a repeating cream pattern and an embossed medallion, glossy clay finish, transparent background.
- Format badges: one 4x3 sprite sheet with wide gaps, glossy clay toy style, same camera angle and lighting, transparent background; sliced and squared locally.
- Tiles: chunky rounded square slab, high three-quarter isometric angle, coloured clay top with an embossed white emblem, cream sandstone edge, transparent background.

## Challenge photographs and fallbacks

Zoomed In uses five colour studio photographs generated for this game (strawberry, pineapple, tennis ball, brass dallah, peacock feather). Each subject has three crops cut from the one photograph, tightest first, plus the full 1280x960 reveal. File names are random so the public image URL never names the answer.

The interface preserves text or simple visual fallbacks when artwork fails. A missing challenge photograph can be replaced by the host. The Three.js scene uses original geometry in `client/src/world/` and falls back to the same board in 2D.

The seven images in `biomes/` are local renders of the playable scenery. The map renderer uses the corresponding orthographic camera to place live team markers and colored tiles. Rebuild these images and camera projections with `npm run bake:maps` after changing the world. This requires Chromium through Playwright or `CHROMIUM_PATH`.
