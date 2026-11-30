# HalayArena

[![CI](https://github.com/tuncbilek0/halay-arena/actions/workflows/ci.yml/badge.svg)](https://github.com/tuncbilek0/halay-arena/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Bridge: AGPL-3.0](https://img.shields.io/badge/tiktok--bridge-AGPL--3.0-orange.svg)](apps/tiktok-bridge/LICENSE)

**A real-time 3D interactive game platform for TikTok LIVE, built around the *halay*, the Anatolian folk dance where everyone joins hands in a line.**

Viewers type `HALAY` in the chat and join the dance as a 3D character with their own name. Gifts trigger special dances, group figures, drum-and-zurna shows and stage effects. Seven more game modes use the same engine. The streamer runs everything from a browser admin panel, and the stream view is a separate page that you add to OBS or TikTok LIVE Studio as a browser source.

| Portrait stream (TikTok 9:16) | Village wedding at night | Henna night |
|---|---|---|
| ![Portrait stream view with the halay leader card, join prompt and dancers in a ring](docs/screenshots/04-dikey-yayin-gece.jpg) | ![Landscape village wedding at night with bloom lighting](docs/screenshots/05-yatay-koy-gece-isima.jpg) | ![Henna night venue with lanterns and the bride](docs/screenshots/09-kina-gecesi.jpg) |

| Tug of war | Sack race | Arm wrestling |
|---|---|---|
| ![Tug of war between the red and blue teams](docs/screenshots/14-halat-yatay.jpg) | ![Sack race on a village track with a live leaderboard](docs/screenshots/21-cuval-yatay-yaris.jpg) | ![Arm wrestling at a wooden table with team members cheering](docs/screenshots/24-bilek-yatay.jpg) |

More screenshots in [docs/screenshots](docs/screenshots). Viewer names in them come from the built-in simulator.

> **Language:** the admin panel, the stream overlay and the announcer are in Turkish, because the platform is made for Turkish-speaking streams. The Turkish README with every feature in detail is [README.tr.md](README.tr.md).

> **Unofficial TikTok connection.** Live events come from [TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector), a reverse-engineered, unofficial library. It can break when TikTok changes its protocol; the game, simulator and admin panel keep working because the connection runs in a separate process. Following TikTok's terms and LIVE rules is the streamer's responsibility. Not affiliated with TikTok or ByteDance.

## Game modes

| Mode | Viewers type | What happens |
|---|---|---|
| **Halay** | `HALAY` | Join the dance line; gifts trigger special dances, figures, a new line leader, drum-and-zurna and stage shows, and the gold-pinning ceremony for the bride and groom |
| **Tug of war** | `KIRMIZI` / `MAVİ` (red / blue) | Likes, comments, follows, shares and gifts add pulling power to your team |
| **Ankara havası** | `OYNA` | A clapping ring; two people dance with wooden spoons in the middle |
| **Kaaba tawaf** | `TAVAF` | Pilgrims circle the Kaaba seven times; each participant's round count is shown. Respectful design: no music, dance or confetti |
| **Stoning of the devil** | `TAŞLA` | Pilgrims walk the Jamarat bridge and throw seven stones at each pillar. Same respectful design |
| **Sack race** | `YARIŞ` | Lanes, a 3-2-1 countdown, viewer support as speed, turbo gifts and a podium |
| **Arm wrestling** | `KIRMIZI` / `MAVİ` | Each team's strongest supporter sits at the table; team power moves the wrist |

Viewers can also type `KADIN` / `ERKEK` (woman / man), alone or with the join word, to choose their character.

**TikTok-compliant mode (on by default):** TikTok's LIVE monetisation rules forbid automated systems that ask for gifts or tie gifts to rewards. With this mode on, gifts give no in-game advantage and the overlay shows no automatic gift reactions; gifts appear only in the admin panel so the streamer can thank people personally.

## Highlights

- **Procedural 3D characters:** a 21-bone skeleton, faces, hair, traditional clothing, a drummer, a zurna player, a bride and a groom. Each viewer gets a persistent look derived from their TikTok user ID. One draw call per character (~5,200 triangles).
- **Six halay styles** (straight halay, govend, shoulder halay, slow halay, Erzurum bar, çepikli with hand claps), ring or half-circle formation, and multi-row snake lines for big crowds.
- **Beat-locked dancing:** steps follow the music's beats, feet stay planted, knees bend with IK and neighbours' hands really meet.
- **Six venues** with day, sunset and night lighting, bloom, real-time shadows and a cinematic auto-director camera with separate portrait and landscape framing.
- **Royalty-free drum and zurna synthesised in code**, or your own songs and playlists from `music/`. `tools/beatmap.mjs` extracts a beat map (spectral flux and dynamic-programming beat tracking) so the dance stays on the beat even when the tempo drifts.
- **Robust event pipeline:** validation, deduplication, gift-streak deltas, like batching and a bounded priority queue that drops joins and likes before gifts under load.
- **Capacity from 1 to 500 people** with a waiting queue, rotation and a roster that survives restarts.
- **Offline Turkish announcer** using the browser's speech synthesis; it filters inappropriate names and makes usernames pronounceable.
- **Resilience:** the 3D scene rebuilds itself after a WebGL context loss, the TikTok bridge restarts after a crash, and memory stays flat in long streams.

## Quick start

Requires **Node.js 22.13+ or 24 LTS**. Nothing else: the database is Node's built-in SQLite.

```bash
git clone https://github.com/tuncbilek0/halay-arena.git
cd halay-arena
npm install
npm run dev
```

1. Sign in to the admin panel at <http://localhost:3000/admin> with the password printed in the console. It is also saved to `data/admin-password.txt`. Set a permanent one with `ADMIN_PASSWORD` in `.env` (copy `.env.example`).
2. Open **Test & simülasyon** and start the simulation, or add viewers by hand.
3. Open the stream view at <http://localhost:3000/overlay>.

On Windows you can double-click `baslat.bat` (development) or `yayin-modu.bat` (streaming mode).

| Command | What it does |
|---|---|
| `npm run dev` | Server (3001) and UI (3000) with hot reload |
| `npm start` | Streaming mode: builds the UI and serves everything on port 3000 |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run typecheck` | TypeScript checks for every package |
| `npm run loadtest` | Command-line load test against a running server |

### Going live

- **OBS:** add a Browser source with `http://localhost:3000/overlay`, 1080×1920 (portrait) or 1920×1080 (landscape), custom FPS 60, "Control audio via OBS" on, and browser-source hardware acceleration enabled.
- **TikTok LIVE Studio** only accepts public HTTPS URLs as a link source. Either run the app on a server behind an HTTPS reverse proxy (Caddy or Nginx, with `TRUST_PROXY=1` and a strong `ADMIN_PASSWORD`), or capture a Chrome app window with the overlay.
- **Connect to TikTok:** start your live stream first, then enter your username under **Canlı yayın** (Live) in the admin panel. A Euler Stream API key (used by the connector for WebSocket signing) can be added in settings if you hit rate limits.

## Architecture

```
apps/
  server/          Fastify + Socket.IO + node:sqlite; the game engine holds the authoritative state
  web/             React + Vite + Tailwind; /overlay (Three.js / React Three Fiber) and /admin
  tiktok-bridge/   separate process: tiktok-live-connector (AGPL-3.0) ↔ JSON IPC
packages/
  shared/          shared types, zod schemas, defaults, text and filter utilities
```

```
TikTok bridge / simulator / test panel
        │  validation → dedupe → streak delta → like batching → priority queue
        ▼
   Game engine  ── joins, queue, rotation, rules, effect scheduler, announcer, statistics
        │  state (up to 10/s) + fx (instant)
        ▼
 Stream overlay (3D)            Admin panel
```

The detailed architecture document is in Turkish: [docs/MIMARI.md](docs/MIMARI.md).

**Performance** (RTX 5060, 1080×1920, shadows on): about 4 ms per frame with 40 characters and 10.7 ms with 100, against a 16.7 ms budget at 60 FPS. Automatic quality lowers resolution, shadows and effects if FPS drops below 48.

## Security

- The admin panel is password-protected with an HMAC-signed session and brute-force limiting.
- The server listens on `127.0.0.1` by default. Set `HOST=0.0.0.0` only with a strong password.
- Every input is validated with zod. Usernames are stripped of HTML and control characters; a Turkish and English profanity filter also catches leetspeak.
- Profile pictures are fetched only from TikTok CDN domains, with size and time limits, and never written to disk.
- API keys are never sent to the overlay.

Please report vulnerabilities privately; see [SECURITY.md](SECURITY.md).

## Licensing

- Everything in this repository is **MIT**, except `apps/tiktok-bridge`, which is **AGPL-3.0-only** because it uses `tiktok-live-connector` 2.x (AGPL-3.0). The main application talks to the bridge only through JSON messages over IPC and never imports it.
- Characters, venues, textures, music and sound effects are generated in code; there are no third-party models, textures or audio files. You are responsible for the licences of any songs you put in `music/`.
- The app offers no real-money prizes, raffles or guaranteed winnings; gifts only trigger visual effects, and anyone can join for free.

Read [docs/LICENSES.md](docs/LICENSES.md) before distributing or selling a build. It is informational, not legal advice.

## Known limits

- Characters and dances are procedural, not motion-captured or scanned; hands are mitten-shaped. The skeleton naming is ready for rigged GLB characters.
- The halay and Ankara havası modes have been used in real streams. Tug of war, Kaaba tawaf, stoning of the devil, sack race and arm wrestling have only been tested locally with the simulator.
- Coin totals in analytics are estimates from the gift values TikTok reports, not the streamer's earnings.
- TikTok may not deliver every like in crowded streams.

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Ramazan Tunçbilek · [RTechOn](https://rtechon.com) · `apps/tiktok-bridge`: [AGPL-3.0-only](apps/tiktok-bridge/LICENSE)
