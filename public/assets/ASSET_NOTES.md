# Asset notes

No custom assets ship in the MVP. Every asset has a fallback:

- World models (`/assets/world/*.glb`, `sky.webp`): owned by GPT Astra. Missing → primitive renderer or 2D board.
- Forfeit cards: CSS cards.
- Mini-game icons: not used; text names.
- Audio: synthesised with WebAudio at runtime (`client/src/state/audio.ts`). No files.
- Emoji: system emoji only.
- Font: Nunito via `@fontsource/nunito` (SIL Open Font License 1.1), bundled at build time.

Record the prompt and licence of any generated or third-party asset added here.
