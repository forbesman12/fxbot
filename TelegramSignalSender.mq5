//+------------------------------------------------------------------+
//|  TelegramSignalSender.mq5                                        |
//|  Detects trade open/close events and POSTs them to a webhook     |
//|  which formats and broadcasts to Telegram automatically.         |
//|                                                                    |
//|  SETUP REQUIRED BEFORE THIS WILL WORK:                           |
//|  1. In MT5: Tools > Options > Expert Advisors                    |
//|     -> check "Allow WebRequest for listed URL"                   |
//|     -> add your server URL, e.g. https://your-app.up.railway.app |
//|  2. Set the inputs below (ServerUrl, WebhookSecret) to match      |
//|     your .env values.                                            |
//|  3. Attach this EA to any one chart - it monitors ALL trades on   |
//|     the account, not just that charts symbol.                    |
//+------------------------------------------------------------------+
#property strict
#property copyright "FX Signal Bot MVP"
#property version   "1.00"

input string ServerUrl      = "https://canteen-progeny-poncho.ngrok-free.dev/webhook/mt-signal"; // Webhook URL
input string WebhookSecret  = "de591102-7179-4408-bdcd-533b4b203a6e";  

int OnInit()
{
   Print("TelegramSignalSender EA initialized. Target: ", ServerUrl);
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Fires on every trade transaction - we handle two cases:           |
//| 1. A pending order is PLACED (announce it immediately)            |
//| 2. A deal is ADDED, i.e. a trade actually executed/closed         |
//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans,
                         const MqlTradeRequest &request,
                         const MqlTradeResult &result)
{
   if(trans.type == TRADE_TRANSACTION_ORDER_ADD)
   {
      HandlePendingOrderPlaced(trans.order);
      return;
   }

   if(trans.type != TRADE_TRANSACTION_DEAL_ADD)
      return;

   ulong dealTicket = trans.deal;
   if(!HistoryDealSelect(dealTicket))
      return;

   long   entry      = HistoryDealGetInteger(dealTicket, DEAL_ENTRY);
   string symbolName = HistoryDealGetString(dealTicket, DEAL_SYMBOL);
   long   dealType   = HistoryDealGetInteger(dealTicket, DEAL_TYPE);
   double price      = HistoryDealGetDouble(dealTicket, DEAL_PRICE);
   double volume     = HistoryDealGetDouble(dealTicket, DEAL_VOLUME);
   long   positionId = HistoryDealGetInteger(dealTicket, DEAL_POSITION_ID);

   // Only handle buy/sell deals (skip balance/credit operations etc.)
   if(dealType != DEAL_TYPE_BUY && dealType != DEAL_TYPE_SELL)
      return;

   string action    = (entry == DEAL_ENTRY_IN) ? "OPEN" : "CLOSE";
   string orderType = (dealType == DEAL_TYPE_BUY) ? "BUY" : "SELL";

   double sl = 0, tp = 0;
   string executionType = "";
   if(action == "OPEN")
   {
      if(PositionSelectByTicket(positionId))
      {
         sl = PositionGetDouble(POSITION_SL);
         tp = PositionGetDouble(POSITION_TP);
      }

      // The deal type only tells us BUY/SELL - to know if this came from
      // a market order, limit order, stop order, or stop-limit order, we
      // need to look up the original order that generated this deal.
      long orderTicket = HistoryDealGetInteger(dealTicket, DEAL_ORDER);
      if(HistoryOrderSelect(orderTicket))
      {
         long rawOrderType = HistoryOrderGetInteger(orderTicket, ORDER_TYPE);
         executionType = GetExecutionTypeLabel(rawOrderType);
      }
   }

   string json = BuildSignalJson(action, symbolName, orderType, executionType,
                                  price, sl, tp, volume, (long)positionId);
   SendWebhook(json);
}

//+------------------------------------------------------------------+
//| Fires when a new order is placed. We only care about PENDING      |
//| order types here (Buy/Sell Limit/Stop/StopLimit) - market orders  |
//| execute immediately and are already announced via the DEAL_ADD    |
//| path above, so broadcasting them here too would duplicate them.   |
//+------------------------------------------------------------------+
void HandlePendingOrderPlaced(ulong orderTicket)
{
   if(!OrderSelect(orderTicket))
      return; // Order may have already filled/vanished by the time we check

   long orderTypeRaw = OrderGetInteger(ORDER_TYPE);
   ENUM_ORDER_TYPE ot = (ENUM_ORDER_TYPE)orderTypeRaw;

   if(ot == ORDER_TYPE_BUY || ot == ORDER_TYPE_SELL)
      return; // Market order - already handled via the deal path

   string symbolName = OrderGetString(ORDER_SYMBOL);
   double price       = OrderGetDouble(ORDER_PRICE_OPEN);
   double sl           = OrderGetDouble(ORDER_SL);
   double tp           = OrderGetDouble(ORDER_TP);
   double volume       = OrderGetDouble(ORDER_VOLUME_CURRENT);

   bool isBuySide = (ot == ORDER_TYPE_BUY_LIMIT || ot == ORDER_TYPE_BUY_STOP ||
                      ot == ORDER_TYPE_BUY_STOP_LIMIT);
   string direction = isBuySide ? "BUY" : "SELL";
   string executionType = GetExecutionTypeLabel(orderTypeRaw);

   string json = BuildSignalJson("PENDING", symbolName, direction, executionType,
                                  price, sl, tp, volume, (long)orderTicket);
   SendWebhook(json);
}

//+------------------------------------------------------------------+
//| Builds the JSON payload sent to the webhook.                      |
//|                                                                    |
//| NOTE: built with string concatenation + DoubleToString() rather   |
//| than StringFormat("%.5f", ...) on purpose. StringFormat can use a  |
//| comma as the decimal separator on Windows machines with certain   |
//| regional settings (common in many European locales), which        |
//| silently breaks the JSON (e.g. "price":1,26340 instead of         |
//| "price":1.26340). DoubleToString() always uses a period.          |
//+------------------------------------------------------------------+
string BuildSignalJson(string action, string symbolName, string orderType,
                        string executionType, double price, double sl,
                        double tp, double volume, long ticket)
{
   return "{\"secret\":\"" + WebhookSecret + "\"," +
          "\"action\":\"" + action + "\"," +
          "\"symbol\":\"" + symbolName + "\"," +
          "\"orderType\":\"" + orderType + "\"," +
          "\"executionType\":\"" + executionType + "\"," +
          "\"price\":" + DoubleToString(price, 5) + "," +
          "\"sl\":" + DoubleToString(sl, 5) + "," +
          "\"tp\":" + DoubleToString(tp, 5) + "," +
          "\"volume\":" + DoubleToString(volume, 2) + "," +
          "\"ticket\":" + IntegerToString((int)ticket) + "}";
}

//+------------------------------------------------------------------+
//| Maps an MQL5 order type constant to a human-readable label        |
//+------------------------------------------------------------------+
string GetExecutionTypeLabel(long orderType)
{
   switch((ENUM_ORDER_TYPE)orderType)
   {
      case ORDER_TYPE_BUY:
      case ORDER_TYPE_SELL:
         return "Market Execution";
      case ORDER_TYPE_BUY_LIMIT:
         return "Buy Limit";
      case ORDER_TYPE_SELL_LIMIT:
         return "Sell Limit";
      case ORDER_TYPE_BUY_STOP:
         return "Buy Stop";
      case ORDER_TYPE_SELL_STOP:
         return "Sell Stop";
      case ORDER_TYPE_BUY_STOP_LIMIT:
         return "Buy Stop Limit";
      case ORDER_TYPE_SELL_STOP_LIMIT:
         return "Sell Stop Limit";
      default:
         return "Market Execution";
   }
}

//+------------------------------------------------------------------+
//| POSTs the JSON payload to the webhook server                     |
//+------------------------------------------------------------------+
void SendWebhook(string jsonBody)
{
   char   postData[];
   char   resultData[];
   string resultHeaders;

   StringToCharArray(jsonBody, postData, 0, WHOLE_ARRAY, CP_UTF8);

   // StringToCharArray may or may not append a trailing null terminator
   // depending on how it is called - trim it ONLY if present, rather than
   // blindly subtracting 1 (which was truncating the actual last
   // character of the JSON, e.g. cutting off the closing brace).
   int size = ArraySize(postData);
   if(size > 0 && postData[size - 1] == 0)
      ArrayResize(postData, size - 1);

   string headers = "Content-Type: application/json\r\n";
   int    timeout = 5000;

   ResetLastError();
   int status = WebRequest("POST", ServerUrl, headers, timeout, postData, resultData, resultHeaders);

   if(status == -1)
   {
      int err = GetLastError();
      Print("WebRequest failed. Error code: ", err);
      if(err == 4060)
         Print("-> URL not whitelisted. Add it in Tools > Options > Expert Advisors.");
   }
   else
   {
      Print("Webhook sent successfully. HTTP status: ", status);
   }
}
//+------------------------------------------------------------------+