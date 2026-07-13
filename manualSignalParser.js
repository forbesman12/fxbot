/**
 * Free, rule-based parser for manually typed signals - no AI call, no cost.
 *
 * Handles common shorthand like:
 *   "GBPUSD buy 1.2634 sl 1.2600 tp 1.2700 tp2 1.2760"
 *   "EUR/USD SELL @1.0850 SL 1.0900 TP 1.0800"
 *
 * Returns null if the text doesn't confidently look like a signal (e.g.
 * casual chat like "hi" or "test") so the bot never broadcasts something
 * that wasn't actually meant to go out.
 */
function parseManualSignal(rawText, { brandName, riskDisclaimer }) {
  const symbolMatch = rawText.match(/\b([A-Z]{3})\s*\/?\s*([A-Z]{3})\b/i);
  const directionMatch = rawText.match(/\b(buy|sell|long|short)\b/i);

  if (!symbolMatch || !directionMatch) {
    return null; // Doesn't look like a signal - don't broadcast it
  }

  const symbol = `${symbolMatch[1]}${symbolMatch[2]}`.toUpperCase();
  const rawDirection = directionMatch[1].toLowerCase();
  const direction = rawDirection === "buy" || rawDirection === "long" ? "BUY" : "SELL";
  const emoji = direction === "BUY" ? "🟢" : "🔴";

  const entryMatch = rawText.match(/(?:@|entry)?\s*(\d+\.\d+)/i);
  const slMatch = rawText.match(/\b(?:sl|stop\s*loss)\b[:\s@]*(\d+\.\d+)/i);
  const tp1Match = rawText.match(/\btp1?\b[:\s@]*(\d+\.\d+)/i);
  const tp2Match = rawText.match(/\btp2\b[:\s@]*(\d+\.\d+)/i);

  const lines = [
    "📊 SIGNAL ALERT",
    "",
    `Pair: ${symbol}`,
    `Direction: ${direction} ${emoji}`,
  ];
  if (entryMatch) lines.push(`Entry: ${entryMatch[1]}`);
  if (slMatch) lines.push(`Stop Loss: ${slMatch[1]}`);
  if (tp1Match) lines.push(`Take Profit 1: ${tp1Match[1]}`);
  if (tp2Match) lines.push(`Take Profit 2: ${tp2Match[1]}`);
  lines.push("", `— ${brandName}`, `⚠️ ${riskDisclaimer}`);

  return lines.join("\n");
}

module.exports = { parseManualSignal };