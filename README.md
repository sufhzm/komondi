<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/b350dc46-90ea-4617-a05b-eff54a7c2d43

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` and `CJ_ACCESS_TOKEN`. Keep the CJ token server-side; do not add it to frontend code.
3. Run the app:
   `npm run dev`

## Autonomous social bots (separate backend)

The customer storefront stays clean and untouched. Ad publishing runs as a
separate process:

```bash
npm run bots:test   # one safe simulation cycle
npm run bots:dry    # continuous simulation
npm run bots        # real publishing (when credentials are configured)
npm run bots:live   # force live mode, ignoring DRY_RUN
```

Configure tokens in `.env` (see `.env.example`) and read
[`bots-worker/README.md`](bots-worker/README.md) for the full guide.

OAuth helpers (X and TikTok):

```bash
npm run bots:oauth        # local callback server on port 8300
npm run bots:auth:x       # prints X authorization URL
npm run bots:auth:tiktok  # prints TikTok authorization URL
npm run bots:auth:meta    # prints Meta (Facebook + Instagram) authorization URL
```

WhatsApp is supported in two ways: a channel webhook bridge (`WA_WEBHOOK_URL`) or
the official WhatsApp Cloud API (`WA_ACCESS_TOKEN`, `WA_PHONE_NUMBER_ID`, `WA_TO`).

Admin control: open the store dashboard and click **«🤖 تحكم البوتات»**. From there
you can toggle each platform, edit its random interval and active hours, switch
between simulation and live mode, and start/stop the background worker. Settings
are stored server-side in `bots-worker/settings.json` and hot-reloaded by the
running worker. Remote access requires `BOTS_ADMIN_TOKEN`; localhost needs none.
