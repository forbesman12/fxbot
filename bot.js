require("dotenv").config();
const { Bot, InlineKeyboard } = require("grammy");
const { parseManualSignal } = require("./manualSignalParser");

const {
  TELEGRAM_BOT_TOKEN,
  ADMIN_USER_IDS,
  TARGET_CHAT_IDS,
  BRAND_NAME,
  RISK_DISCLAIMER,
} = process.env;

const missing = [];
if (!TELEGRAM_BOT_TOKEN) missing.push("TELEGRAM_BOT_TOKEN");
if (!ADMIN_USER_IDS) missing.push("ADMIN_USER_IDS");
if (!TARGET_CHAT_IDS) missing.push("TARGET_CHAT_IDS");
if (missing.length) {
  console.error(`Missing required .env variables: ${missing.join(", ")}`);
  console.error("Copy .env.example to .env and fill in your values.");
  process.exit(1);
}

const adminIds = ADMIN_USER_IDS.split(",").map((id) => id.trim());
const targetChatIds = TARGET_CHAT_IDS.split(",").map((id) => id.trim());
const brandName = BRAND_NAME || "Your Academy";
const riskDisclaimer = RISK_DISCLAIMER || "Trading involves risk. Trade responsibly.";

const bot = new Bot(TELEGRAM_BOT_TOKEN);

function isAdmin(userId) {
  return adminIds.includes(String(userId));
}

/** Sends a pre-formatted message to every configured destination channel/group. */
async function broadcastToChannels(message) {
  const results = await Promise.allSettled(
    targetChatIds.map((target) => bot.api.sendMessage(target, message))
  );
  const failures = results.filter((r) => r.status === "rejected");
  return { total: targetChatIds.length, failures };
}

// --- Manual flow: admin pastes raw/messy signal text directly in chat ---
bot.command("start", (ctx) => {
  ctx.reply(
    "👋 FX Signal Bot ready.\n\n" +
      "Send me a signal like:\n" +
      "GBPUSD buy 1.2634 sl 1.2600 tp 1.2700 tp2 1.2760\n\n" +
      "I'll format and broadcast it to your configured channel(s). Trades " +
      "placed in MT4/MT5 with the companion EA installed broadcast " +
      "automatically - no typing needed."
  );
});

bot.on("message:text", async (ctx) => {
  const text = ctx.message.text;
  if (text.startsWith("/")) return;

  const userId = ctx.from.id;
  if (!isAdmin(userId)) {
    await ctx.reply("⛔ You're not authorized to broadcast signals with this bot.");
    return;
  }

  try {
    const formatted = parseManualSignal(text, { brandName, riskDisclaimer });

    if (!formatted) {
      await ctx.reply(
        "🤔 That doesn't look like a signal, so I didn't broadcast it.\n\n" +
          "Expected format:\nGBPUSD buy 1.2634 sl 1.2600 tp 1.2700"
      );
      return;
    }

    const { total, failures } = await broadcastToChannels(formatted);

    if (failures.length === 0) {
      await ctx.reply(`✅ Broadcast sent to ${total} destination(s):\n\n${formatted}`);
    } else {
      await ctx.reply(
        `⚠️ Sent with ${failures.length} failure(s). Check the bot is an admin in all target channels.\n\n` +
          failures.map((f) => f.reason.message).join("\n")
      );
    }
  } catch (err) {
    console.error(err);
    await ctx.reply(`❌ Error formatting/sending signal: ${err.message}`);
  }
});

// --- Approve/Reject flow for auto-broadcast pending confirmations ---
// In-memory store is fine for an MVP/single-instance deployment. If you
// later run multiple instances, move this to Redis or a DB table.
const pendingApprovals = new Map();

function requestApproval(message, id) {
  pendingApprovals.set(id, message);
  const keyboard = new InlineKeyboard()
    .text("✅ Approve & send", `approve:${id}`)
    .text("❌ Reject", `reject:${id}`);

  return Promise.all(
    adminIds.map((adminId) =>
      bot.api.sendMessage(
        adminId,
        `🔔 New signal from MT4/MT5 awaiting approval:\n\n${message}`,
        { reply_markup: keyboard }
      )
    )
  );
}

bot.on("callback_query:data", async (ctx) => {
  const data = ctx.callbackQuery.data;
  const [action, id] = data.split(":");
  const message = pendingApprovals.get(id);

  if (!message) {
    await ctx.answerCallbackQuery({ text: "This signal is no longer pending." });
    return;
  }

  if (!isAdmin(ctx.from.id)) {
    await ctx.answerCallbackQuery({ text: "Not authorized." });
    return;
  }

  pendingApprovals.delete(id);

  if (action === "approve") {
    const { total, failures } = await broadcastToChannels(message);
    await ctx.answerCallbackQuery({ text: "Sent!" });
    await ctx.editMessageText(
      failures.length === 0
        ? `✅ Sent to ${total} destination(s):\n\n${message}`
        : `⚠️ Sent with ${failures.length} failure(s):\n\n${message}`
    );
  } else {
    await ctx.answerCallbackQuery({ text: "Rejected." });
    await ctx.editMessageText(`❌ Rejected, not sent:\n\n${message}`);
  }
});

bot.catch((err) => {
  console.error("Bot error:", err);
});

module.exports = {
  bot,
  isAdmin,
  broadcastToChannels,
  requestApproval,
  adminIds,
  targetChatIds,
  brandName,
  riskDisclaimer,
};





