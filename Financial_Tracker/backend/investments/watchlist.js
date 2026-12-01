// Market watch list: the stocks shown in the side panel of the Investments page.
// Add or remove tickers here, then restart the backend.
//
//   US stocks     plain tickers            AAPL
//   London stocks end in .L                VUAG.L
//   Crypto        looks like               BTC-USD
//
// Keep it to around 20. Every ticker is one request to Yahoo, and too many at once get rate limited.
// Prices are shown in GBP. Don't add index symbols (they start with ^); they aren't money.
export const WATCHLIST = [
  // US
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'JPM', 'V', 'NFLX',
  // London funds
  'VUAG.L', 'VWRP.L', 'VUSA.L',
  // London shares
  'SHEL.L', 'AZN.L', 'HSBA.L', 'BARC.L', 'LLOY.L',
  // Crypto
  'BTC-USD', 'ETH-USD',
]