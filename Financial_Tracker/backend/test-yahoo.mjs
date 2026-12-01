const url = 'https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=1d&interval=5m'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

for (const [label, headers] of [
  ['no headers', {}],
  ['browser User-Agent', { 'User-Agent': UA }],
]) {
  const res = await fetch(url, { headers })
  console.log(label, '->', res.status)
}