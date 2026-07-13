require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const { bot, broadcastToChannels, requestApproval, brandName, riskDisclaimer } =
  require("./bot");
const { formatMtSignal } = require("./mtSignalFormatter");

const PORT = process.env.PORT || 3000;
const MT_WEBHOOK_SECRET = process.env.MT_WEBHOOK_SECRET;
const AUTO_BROADCAST = (process.env.AUTO_BROADCAST || "false").toLowerCase() === "true";

if (!MT_WEBHOOK_SECRET) {
  console.error("Missing MT_WEBHOOK_SECRET in .env - required to authenticate the EA.");
  process.exit(1);
}

const app = express();
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  })
);

// Catch JSON parse errors and log the exact raw bytes we received, so we
// can see precisely what the EA sent instead of guessing.
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
    console.error("--- Received malformed JSON from MT4/MT5 ---");
    console.error("Raw body:", req.rawBody);
    console.error("Parse error:", err.message);
    console.error("--------------------------------------------");
    return res.status(400).json({ error: "Invalid JSON", raw: req.rawBody });
  }
  next(err);
});

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.post("/webhook/mt-signal", async (req, res) => {
  const { secret, ...payload } = req.body || {};

  // Constant-time comparison to avoid timing attacks on the shared secret
  const secretBuf = Buffer.from(String(secret || ""));
  const expectedBuf = Buffer.from(String(MT_WEBHOOK_SECRET));
  const isValidSecret =
    secretBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(secretBuf, expectedBuf);

  if (!isValidSecret) {
    return res.status(401).json({ error: "Invalid secret" });
  }

  if (!payload.symbol || !payload.action) {
    return res.status(400).json({ error: "Missing required fields (symbol, action)" });
  }

  try {
    const formatted = formatMtSignal(payload, { brandName, riskDisclaimer });

    if (AUTO_BROADCAST) {
      const { total, failures } = await broadcastToChannels(formatted);
      console.log(`Auto-broadcast sent to ${total} destination(s), ${failures.length} failed`);
    } else {
      const approvalId = crypto.randomUUID();
      await requestApproval(formatted, approvalId);
      console.log(`Signal queued for admin approval: ${approvalId}`);
    }

    res.json({ status: "received" });
  } catch (err) {
    console.error("Error processing MT signal:", err);
    res.status(500).json({ error: err.message });
  }
});

async function start() {
  await bot.start({
    onStart: () => console.log("Telegram bot polling started."),
  });
}

app.listen(PORT, () => {
  console.log(`Webhook server listening on port ${PORT}`);
  console.log(`MT4/MT5 EA should POST to: http://<your-host>:${PORT}/webhook/mt-signal`);
  console.log(`Auto-broadcast mode: ${AUTO_BROADCAST ? "ON (sends immediately)" : "OFF (requires admin approval)"}`);
});

start();