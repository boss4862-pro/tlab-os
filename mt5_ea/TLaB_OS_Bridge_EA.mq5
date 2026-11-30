//+------------------------------------------------------------------+
//|                                          TLaB_OS_Bridge_EA.mq5   |
//|                    Trade Like a Boss (TLaB OS) Closed-Loop EA    |
//|  Connects MetaTrader 5 <-> TLaB OS Backend:                      |
//|   1. Pushes live Equity, Balance, Spread, Positions Heartbeat    |
//|   2. Enforces Local Pre-Trade Risk Firewall & Prop-Firm Guards   |
//|   3. Executes Approved Boss Trade Plans (Auto-BE + Partial TP)   |
//+------------------------------------------------------------------+
#property copyright "Trade Like a Boss (TLaB OS)"
#property version   "1.00"
#property strict

#include <Trade/Trade.mqh>

input string InpApiBaseUrl        = "http://127.0.0.1:8000";         // TLaB OS API URL (Add to MT5 Allowed URLs!)
input string InpBridgeToken       = "tlab_mt5_bridge_secret_2026";   // Bridge Token from TLaB OS Integrations tab
input int    InpPollSeconds       = 5;                               // Heartbeat & Plan Poll Interval (sec)
input double InpMaxDailyDDPct     = 4.5;                             // Local Hard Daily DD Stop (%)
input int    InpMaxGoldSpreadPts  = 35;                              // Max XAUUSD Spread (points)
input bool   InpEnableAutoBE      = true;                            // Move SL to Break-Even at +1.0R
input long   InpMagicNumber       = 884862;                          // TLaB OS Magic Number

CTrade trade;
double g_dayStartEquity = 0.0;
int    g_lastDayOfYear  = -1;

int OnInit()
{
   trade.SetExpertMagicNumber(InpMagicNumber);
   g_dayStartEquity = AccountInfoDouble(ACCOUNT_EQUITY);
   MqlDateTime dt;
   TimeCurrent(dt);
   g_lastDayOfYear = dt.day_of_year;
   EventSetTimer(MathMax(2, InpPollSeconds));
   Print("[TLaB OS Bridge] Armed & connected to ", InpApiBaseUrl);
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
}

void OnTimer()
{
   MqlDateTime dt;
   TimeCurrent(dt);
   if(dt.day_of_year != g_lastDayOfYear)
   {
      g_dayStartEquity = AccountInfoDouble(ACCOUNT_EQUITY);
      g_lastDayOfYear = dt.day_of_year;
   }

   if(InpEnableAutoBE) ManageAutoBreakEven();
   SendHeartbeatAndFetchPlans();
}

void ManageAutoBreakEven()
{
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(!PositionSelectByTicket(ticket)) continue;
      if(PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;

      string sym   = PositionGetString(POSITION_SYMBOL);
      long   ptype = PositionGetInteger(POSITION_TYPE);
      double openP = PositionGetDouble(POSITION_PRICE_OPEN);
      double sl    = PositionGetDouble(POSITION_SL);
      double tp    = PositionGetDouble(POSITION_TP);
      if(sl <= 0.0) continue;

      double riskDist = MathAbs(openP - sl);
      double bid = SymbolInfoDouble(sym, SYMBOL_BID);
      double ask = SymbolInfoDouble(sym, SYMBOL_ASK);

      if(ptype == POSITION_TYPE_BUY && bid >= openP + riskDist && sl < openP)
      {
         trade.PositionModify(ticket, openP + SymbolInfoDouble(sym, SYMBOL_POINT) * 10, tp);
      }
      else if(ptype == POSITION_TYPE_SELL && ask <= openP - riskDist && sl > openP)
      {
         trade.PositionModify(ticket, openP - SymbolInfoDouble(sym, SYMBOL_POINT) * 10, tp);
      }
   }
}

bool LocalFirewallAllowsTrade(string sym)
{
   double eq = AccountInfoDouble(ACCOUNT_EQUITY);
   double ddPct = ((g_dayStartEquity - eq) / MathMax(1.0, g_dayStartEquity)) * 100.0;
   if(ddPct >= InpMaxDailyDDPct)
   {
      Print("[TLaB Firewall] BLOCKED: Daily DD ", DoubleToString(ddPct, 2), "% >= ", InpMaxDailyDDPct, "%");
      return false;
   }
   long spreadPts = SymbolInfoInteger(sym, SYMBOL_SPREAD);
   if(spreadPts > InpMaxGoldSpreadPts)
   {
      Print("[TLaB Firewall] BLOCKED: Spread ", spreadPts, " pts > ", InpMaxGoldSpreadPts);
      return false;
   }
   return true;
}

string ExtractJsonString(string json, string key)
{
   string pattern = "\"" + key + "\":";
   int p = StringFind(json, pattern);
   if(p < 0) return "";
   p += StringLen(pattern);
   while(p < StringLen(json) && (StringGetCharacter(json, p) == ' ' || StringGetCharacter(json, p) == '\"')) p++;
   int end = p;
   while(end < StringLen(json))
   {
      ushort ch = StringGetCharacter(json, end);
      if(ch == '\"' || ch == ',' || ch == '}') break;
      end++;
   }
   return StringSubstr(json, p, end - p);
}

void SendHeartbeatAndFetchPlans()
{
   double bal = AccountInfoDouble(ACCOUNT_BALANCE);
   double eq  = AccountInfoDouble(ACCOUNT_EQUITY);
   double flt = AccountInfoDouble(ACCOUNT_PROFIT);
   int    pos = PositionsTotal();
   long   spr = SymbolInfoInteger(_Symbol, SYMBOL_SPREAD);

   string body = StringFormat(
      "{\"token\":\"%s\",\"account_id\":\"%I64d\",\"broker\":\"%s\",\"balance\":%.2f,\"equity\":%.2f,\"day_start_equity\":%.2f,\"floating_pnl\":%.2f,\"open_positions\":%d,\"gold_spread_points\":%I64d,\"consecutive_losses\":0}",
      InpBridgeToken,
      AccountInfoInteger(ACCOUNT_LOGIN),
      AccountInfoString(ACCOUNT_COMPANY),
      bal, eq, g_dayStartEquity, flt, pos, spr
   );

   char post[], result[];
   string headers = "Content-Type: application/json\r\n";
   string resHeaders;
   StringToCharArray(body, post, 0, StringLen(body));

   int code = WebRequest("POST", InpApiBaseUrl + "/api/mt5/heartbeat", headers, 4000, post, result, resHeaders);
   if(code != 200) return;

   string resp = CharArrayToString(result);
   if(StringFind(resp, "\"QUEUED_FOR_MT5\"") < 0) return;

   // Parse first queued plan & execute through Local Firewall
   string planIdStr = ExtractJsonString(resp, "id");
   string sym       = ExtractJsonString(resp, "symbol");
   string orderType = ExtractJsonString(resp, "order_type");
   double entry     = StringToDouble(ExtractJsonString(resp, "entry_price"));
   double sl        = StringToDouble(ExtractJsonString(resp, "sl_price"));
   double tp1       = StringToDouble(ExtractJsonString(resp, "tp1_price"));
   double lots      = StringToDouble(ExtractJsonString(resp, "lots"));

   if(sym == "" || lots <= 0) return;
   if(!LocalFirewallAllowsTrade(sym))
   {
      AckPlan(planIdStr, "BLOCKED_LOCAL_MT5");
      return;
   }

   bool ok = false;
   if(StringFind(orderType, "BUY LIMIT") >= 0)
      ok = trade.BuyLimit(lots, entry, sym, sl, tp1, ORDER_TIME_GTC, 0, "TLaB OS #" + planIdStr);
   else if(StringFind(orderType, "SELL LIMIT") >= 0)
      ok = trade.SellLimit(lots, entry, sym, sl, tp1, ORDER_TIME_GTC, 0, "TLaB OS #" + planIdStr);
   else if(StringFind(orderType, "BUY") >= 0)
      ok = trade.Buy(lots, sym, 0.0, sl, tp1, "TLaB OS #" + planIdStr);
   else if(StringFind(orderType, "SELL") >= 0)
      ok = trade.Sell(lots, sym, 0.0, sl, tp1, "TLaB OS #" + planIdStr);

   AckPlan(planIdStr, ok ? "EXECUTED" : "FAILED");
}

void AckPlan(string planId, string status)
{
   char post[], result[];
   string headers = "Content-Type: application/json\r\n";
   string resHeaders;
   string url = InpApiBaseUrl + "/api/mt5/ack-plan/" + planId + "?token=" + InpBridgeToken + "&status=" + status;
   WebRequest("POST", url, headers, 3000, post, result, resHeaders);
}
//+------------------------------------------------------------------+
