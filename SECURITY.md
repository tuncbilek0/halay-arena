# Security Policy

HalayArena processes live chat from strangers and has a password-protected admin panel, so security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately through GitHub: [Security → Report a vulnerability](https://github.com/tuncbilek0/halay-arena/security/advisories/new).

Include what an attacker could do, how to reproduce it, and the commit you tested. You can expect a first answer within 7 days.

## In scope

- Anything a TikTok viewer can trigger through usernames, comments or gifts: script injection in the overlay or admin panel, crashing the server, bypassing filters or capacity limits
- Bypassing admin authentication, session signing or brute-force limiting
- The profile-picture proxy fetching anything other than TikTok CDN images
- Secrets (admin password, API keys) reaching the overlay or logs

## Out of scope

- TikTok's own platform and the unofficial `tiktok-live-connector` library (report those upstream)
- Running with `HOST=0.0.0.0` and a weak or empty admin password
