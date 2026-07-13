/**
 * Deterministic formatter for signals coming from the MT4/MT5 EA webhook.
 *
 * This data is already structured and exact (real prices from the trade),
 * so it's templated directly rather than run through any parsing logic -
 * fast, free, and no risk of misreading a value.
 */
function formatPrice(value, symbol) {
  const decimals = symbol && symbol.toUpperCase().includes("JPY") ? 3 : 5;
  return Number(value).toFixed(decimals);
}

function formatMtSignal(payload, { brandName, riskDisclaimer }) {
  const { action, symbol, orderType, executionType, price, sl, tp, volume, ticket } = payload;

  const directionEmoji = orderType === "BUY" ? "🟢" : "🔴";

  if (action === "OPEN") {
    const lines = [
      "📊 SIGNAL ALERT",
      "",
      `Pair: ${symbol}`,
      `Direction: ${orderType} ${directionEmoji}`,
    ];
    if (executionType) lines.push(`Execution: ${executionType}`);
    lines.push(`Entry: ${formatPrice(price, symbol)}`);
    if (sl && Number(sl) !== 0) lines.push(`Stop Loss: ${formatPrice(sl, symbol)}`);
    if (tp && Number(tp) !== 0) lines.push(`Take Profit: ${formatPrice(tp, symbol)}`);
    if (volume) lines.push(`Lot size: ${Number(volume).toFixed(2)}`);
    lines.push("", `— ${brandName}`, `⚠️ ${riskDisclaimer}`);
    return lines.join("\n");
  }

  if (action === "PENDING") {
    const lines = [
      "⏳ PENDING ORDER PLACED",
      "",
      `Pair: ${symbol}`,
      `Direction: ${orderType} ${directionEmoji}`,
      `Execution: ${executionType}`,
      `Trigger price: ${formatPrice(price, symbol)}`,
    ];
    if (sl && Number(sl) !== 0) lines.push(`Stop Loss: ${formatPrice(sl, symbol)}`);
    if (tp && Number(tp) !== 0) lines.push(`Take Profit: ${formatPrice(tp, symbol)}`);
    if (volume) lines.push(`Lot size: ${Number(volume).toFixed(2)}`);
    lines.push("", `— ${brandName}`, `⚠️ ${riskDisclaimer}`);
    return lines.join("\n");
  }

  if (action === "CLOSE") {
    const lines = [
      "✅ TRADE CLOSED",
      "",
      `Pair: ${symbol}`,
      `Direction: ${orderType} ${directionEmoji}`,
      `Close price: ${formatPrice(price, symbol)}`,
    ];
    if (volume) lines.push(`Lot size: ${Number(volume).toFixed(2)}`);
    lines.push("", `— ${brandName}`);
    return lines.join("\n");
  }

  // Fallback for any other action type (e.g. MODIFY) - keep it minimal
  return [
    `ℹ️ Trade update (${action || "UNKNOWN"})`,
    `Pair: ${symbol}`,
    `Ticket: ${ticket}`,
    "",
    `— ${brandName}`,
  ].join("\n");
}

module.exports = { formatMtSignal };