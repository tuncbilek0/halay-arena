# Contributing to HalayArena

Thanks for your interest! Bug reports, new halay styles, venues, game modes, translations and pull requests are all welcome. Issues and pull requests can be written in English or Turkish.

## Getting started

1. Fork the repository and clone your fork.
2. `npm install`, then `npm run dev`.
3. Sign in at <http://localhost:3000/admin> with the password printed in the console, and start the simulator under **Test & simülasyon**.
4. Watch your change at <http://localhost:3000/overlay> in both portrait (`?layout=portrait`) and landscape (`?layout=landscape`).
5. Run `npm run typecheck` and `npm test`.
6. Open a pull request against `main` and fill in the template.

## Ground rules

- **Keep the AGPL boundary.** Only `apps/tiktok-bridge` may import `tiktok-live-connector`. Everything else talks to it through the IPC messages in `apps/server/src/live`.
- **The server is authoritative.** Game rules live in `apps/server/src/game`; the overlay only renders state and effects.
- **No third-party models, textures or audio.** Everything is generated in code so the repository stays freely licensable.
- **Respect TikTok's rules.** Don't add mechanics that ask for gifts or tie gifts to rewards, and keep TikTok-compliant mode working.
- **Religious modes stay respectful:** no music, dance, confetti or caricatures in the tawaf and stoning modes.
- **Tests:** new game rules should come with tests next to the code (`*.test.ts`).

## Where things are

See the architecture overview in the [README](README.md#architecture) and the detailed document in Turkish: [docs/MIMARI.md](docs/MIMARI.md).

## Code of conduct

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
