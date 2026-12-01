# Asset notes

All art is original, generated on 1 December 2026 with **GPT Image 2.6** in Figma Weave
(84 Weave credits), then cropped, resized and converted to WebP. Total shipped: about 1.1 MB.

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
| `minigames/<id>.webp` | 13 mini-game icons, one per `content/minigames.json` id | 256px |
| `ui/logo.webp` | "The Climb" wordmark | 900px wide |
| `ui/hero.webp` | Join and home hero: all 8 climbers racing up a hill to the crown (generated with the 8 pawns as reference images) | 1200x675 |
| `ui/die.webp`, `ui/trophy.webp` | Toy die, crown on cushion | 256 / 420px |
| `ui/card-green.webp`, `ui/card-red.webp` | Forfeit card backs | 480px tall |

## Prompt pattern

- Characters: "Original plush toy character for a cozy party board game: a chubby <ANIMAL>, <COLOUR> (<HEX>) fuzzy fur, cream belly, <one accessory>, big friendly glossy eyes, small stubby arms and feet, <pose>. Stylized 3D render, soft fuzzy plush material with visible fibres, chunky rounded proportions, warm soft studio light, subtle rim light. Full body, front three-quarter view, centred, isolated on a transparent background, no ground, no shadow, no text, no logos, not based on any existing game or franchise."
- Icons: "Game icon: <object>. Stylized 3D toy render, soft clay and candy materials, saturated colours, warm light, bold readable silhouette at small sizes. Centred, isolated on a transparent background, no shadow, no text, no logos."
- Tiles: chunky rounded square slab, high three-quarter isometric angle, coloured clay top with an embossed white emblem, cream sandstone edge, transparent background.

## Fallbacks

Every image is loaded through `Art` (`client/src/components/common.tsx`), which swaps in a CSS
fallback (colour disc with initial, coloured block, plain text) if a file fails to load.
The 3D world (`/assets/world/*`) remains owned by GPT Astra.
