# Licences and commercial use

> This document is informational and **not legal advice.** Talk to a lawyer before selling or distributing the product. Turkish version: [LISANSLAR.md](LISANSLAR.md).

## This repository

| Part | Licence |
|---|---|
| Everything except `apps/tiktok-bridge` | [MIT](../LICENSE) |
| `apps/tiktok-bridge` | [AGPL-3.0-only](../apps/tiktok-bridge/LICENSE) |

## Third-party dependencies

| Package | Licence | Where |
|---|---|---|
| three, @react-three/fiber, @react-three/drei | MIT | Stream overlay |
| react, react-dom, zustand, socket.io(-client) | MIT | Web / server |
| fastify, @fastify/static, zod, tsx, concurrently | MIT | Server / development |
| vite, @vitejs/plugin-react, tailwindcss, vitest | MIT | Build / tests |
| dotenv | BSD-2-Clause | Server |
| typescript | Apache-2.0 | Development |
| tiktok-live-api-sdk | MIT | Bridge (indirect) |
| **tiktok-live-connector 2.5.0** | **AGPL-3.0-only** | **Only `apps/tiktok-bridge`** |
| **tiktok-live-proto** | **AGPL-3.0-only** | **Only the bridge (indirect)** |
| Baloo 2, Inter (@fontsource packages) | SIL Open Font License 1.1 | UI fonts (bundled, no internet needed) |

## About AGPL-3.0

`tiktok-live-connector` 1.x was MIT-licensed; the current 2.x is **AGPL-3.0**. AGPL may require you to share source code under the same licence when you **distribute** the software, or offer a modified version to users over a network.

In HalayArena the library is used only in the `apps/tiktok-bridge` package, which runs as a **separate process**. The main application talks to it only through JSON IPC messages and never imports it. This arm's-length separation is a common approach, but where AGPL's reach ends is open to legal interpretation.

Practical options:

1. **Using it for your own streams (no distribution):** usually the lowest risk.
2. **Selling or distributing the product:**
   - (a) Distribute the bridge under AGPL with its source code and keep the main application separate. Have a lawyer confirm this is enough.
   - (b) Replace the bridge with an official or commercially licensed third-party API, for example Euler Stream's paid WebSocket API. Only `apps/server/src/live/tiktokSource.ts` and the bridge change; the event format stays the same.
3. Ask the library's author whether a commercial licence is available.

## TikTok and Euler Stream

- TikTok-Live-Connector is **unofficial**. TikTok's terms may restrict automated data access; the streamer bears the risk and responsibility of using it.
- WebSocket signing goes through the third-party **Euler Stream** service, whose terms also apply. The username and room information of the stream you connect to are sent to this service. By default your TikTok session cookies are not sent (`authenticateWs: false`).
- The app offers **no real-money prizes, raffles or guaranteed winnings** for gifts. Gifts only trigger visual and entertainment effects, and anyone can join without sending gifts. Still, check TikTok's current LIVE Community Guidelines and Virtual Items Policy (for example promises in exchange for gifts, or gambling-like mechanics) before streaming.

## Project content

- 3D characters, venues, textures, music and sound effects are **generated in code**; the project contains no third-party models, textures or audio files.
- You are responsible for the licences of the files you put in the `music/` folder.
