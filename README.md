# FX Signal Bot (MVP)

Two ways to get a signal into your Telegram channel, cleanly formatted,
with zero manual retyping — and **zero AI/API cost**, since both paths
use free, rule-based formatting:

1. **Manual**: an admin types a shorthand signal into a chat with the bot
   (e.g. `GBPUSD buy 1.2634 sl 1.2600 tp 1.2700`) -> the bot parses and
   formats it -> broadcasts to your channel(s).
2. **Automatic**: a trader places a trade in MT4/MT5 -> a small Expert
   Advisor (EA) detects it and calls this bot's webhook -> the bot
   formats it and broadcasts it, either instantly or after a one-tap
   admin approval.

Cost to run: **$0** — no Anthropic/Claude API key needed at all. Both
formatters are plain JavaScript pattern-matching, not AI calls.

## Architecture

```
MT4/MT5 (EA)  --webhook (HTTPS POST)-->  server.js  --Telegram API-->  Channel(s)
                                             |
Admin (Telegram DM, shorthand text)  ----->  bot.js (parses, no AI)
```

- `bot.js` — the Telegram bot: manual text-signal handling, admin
  authorization, approve/reject inline buttons.
- `manualSignalParser.js` — free, regex-based parser for shorthand typed
  signals (e.g. `GBPUSD buy 1.2634 sl 1.2600 tp 1.2700`). Falls back to
  passing text through unchanged if it can't confidently parse it.
- `mtSignalFormatter.js` — deterministic template formatter for structured
  MT4/MT5 payloads.
- `server.js` — Express server exposing `/webhook/mt-signal`, wires
  everything together, and starts the Telegram bot polling loop.
- `ea/TelegramSignalSender.mq5` — the MT5 Expert Advisor the trader
  installs in their terminal.

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Create your bot with @BotFather
Message **@BotFather** on Telegram → `/newbot` → follow prompts → copy
the token.

### 3. Get your Telegram numeric user ID
Message **@userinfobot** on Telegram — it replies with your numeric ID.
This goes in `ADMIN_USER_IDS`.

### 4. Add the bot to your channel(s)/group(s)
1. Add your bot to the target channel/group.
2. Promote it to **Admin** (needs permission to post).
3. Get the numeric chat ID: for a public channel, `@yourchannelusername`
   works directly. For private channels/groups, forward a message from
   it to **@userinfobot**, or inspect `getUpdates` after someone posts.

### 5. Configure environment variables
```bash
cp .env.example .env
```
Fill in `TELEGRAM_BOT_TOKEN`, `ADMIN_USER_IDS`, `TARGET_CHAT_IDS`,
`BRAND_NAME`, `RISK_DISCLAIMER`.

For the MT4/MT5 path, also generate a secret:
```bash
node -e "console.log(require('crypto').randomUUID())"
```
Put that in `MT_WEBHOOK_SECRET`. Decide `AUTO_BROADCAST`:
- `true` → every trade broadcasts instantly, no review.
- `false` (recommended to start) → each trade is sent to admins first
  with **Approve / Reject** buttons before it goes public. This is worth
  keeping on until the trader trusts the pipeline — it catches fat-finger
  trades or test trades before they hit a public channel.

### 6. Run it
```bash
npm start
```
You'll see the webhook server come up and the Telegram bot start polling.

### 7. Expose the server so MT4/MT5 can reach it

`WebRequest` in MT4/MT5 needs a real HTTPS URL — not `localhost`. Two options:

**A. Quick local testing — ngrok (free)**
```bash
ngrok http 3000
```
Use the `https://....ngrok-free.app` URL it gives you (changes each
restart on the free plan — fine for testing, not for production).

**B. Free 24/7 hosting for real use**
Deploy this repo to **Railway.app**, **Render.com** (as a "Web Service",
since it needs to receive inbound HTTP now), or **Fly.io** — all have
free tiers sufficient for this traffic level, and give you a permanent
HTTPS URL.

### 8. Set up the MT5 side
1. Open `ea/TelegramSignalSender.mq5` in MetaEditor, update the two
   `input` values at the top (`ServerUrl`, `WebhookSecret`) to match your
   deployed URL and `.env` secret, then compile.
2. In MT5: **Tools > Options > Expert Advisors** → check "Allow
   WebRequest for listed URL" → add your server's URL.
3. Attach the compiled EA to any one chart (it monitors the whole
   account, not just that symbol).
4. Place a test trade on a demo account — you (or your admins) should
   get a Telegram message within seconds.

> **MT4 note**: this EA is written for MT5 (MQL5). MT4 uses a different
> but similar API (MQL4) — if your trader is on MT4, let me know and
> I'll port it; the webhook/server side stays identical either way.

## Guardrails built in

- Only Telegram user IDs in `ADMIN_USER_IDS` can trigger a manual
  broadcast or approve/reject a pending one.
- The webhook endpoint requires a shared secret, compared using a
  constant-time check to resist timing attacks.
- Both formatters are deterministic pattern-matching, not AI — there's
  no risk of a model inventing a price or adding unwanted commentary,
  and no external API dependency for signal formatting.
- Every broadcast includes your risk disclaimer automatically.
- `AUTO_BROADCAST=false` gives a human veto before anything goes out
  publicly — flip to `true` only once you trust the pipeline.

## Note on the manual flow's parsing

Since there's no AI in the loop anymore, the manual parser only
recognizes fairly standard shorthand (pair, buy/sell, sl/tp keywords).
Very unusual phrasing may fall through to the "pass text through as-is"
fallback rather than being restructured. If your trader's shorthand style
isn't being parsed correctly, share a few real examples and the regex
patterns in `manualSignalParser.js` can be tuned to match.

## Known limitations (MVP scope)

- One `.env` = one trader/tenant. Multi-tenant (many traders on one
  deployment) is a later step, not needed to pilot with your first
  client.
- MT4/MT5 positions only support a single Take Profit natively, so
  multi-TP signals aren't auto-detected from the platform (the manual
  typed flow does support a second TP via `tp2`, e.g.
  `GBPUSD buy 1.2634 sl 1.2600 tp1 1.2700 tp2 1.2760`).
- Pending approvals are stored in memory — if the server restarts, any
  not-yet-approved signal is lost (rare in practice, but worth knowing).

## Next steps (not in this MVP)

- WhatsApp inbound lead-qualification bot (separate module)
- Persisting signals to a database for a public track-record page
- Multi-trader / multi-tenant support
