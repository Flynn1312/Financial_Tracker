'use strict';

/**
 * Price provider (Yahoo Finance chart API - no API key needed).
 *
 * NOTE: this is Yahoo's unofficial public endpoint. It works well for a personal
 * project but has no SLA. Everything the rest of the app needs is behind the four
 * exported functions below, so swapping to Twelve Data / Finnhub / Alpha Vantage
 * later only means rewriting this one file.
 *
 * Requires Node 18+ (global fetch). ES module version.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const MAX_CONCURRENT = 2; // keep request bursts small so Yahoo doesn't rate-limit us

// Chart ranges the page offers: today, last week, last month.
const RANGES = {
  '1d': { range: '1d', interval: '5m', ttl: 60 * 1000 },
  '1w': { range: '5d', interval: '30m', ttl: 5 * 60 * 1000 },
  '1m': { range: '1mo', interval: '60m', ttl: 15 * 60 * 1000 },
};

const cache = new Map();

function memo(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.promise;
  const promise = load();
  const entry = { exp: Date.now() + ttl, promise };
  cache.set(key, entry);
  // A failed lookup is remembered for 20s so we don't hammer the service.
  promise.catch(() => {
    entry.exp = Date.now() + 20 * 1000;
  });
  return promise;
}

function providerError(message) {
  const err = new Error(message);
  err.status = 502;
  err.expose = true;
  return err;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let active = 0;
const waiting = [];
function limited(task) {
  return new Promise((resolve, reject) => {
    const run = async () => {
      active++;
      try {
        resolve(await task());
      } catch (err) {
        reject(err);
      } finally {
        active--;
        const next = waiting.shift();
        if (next) next();
      }
    };
    if (active < MAX_CONCURRENT) run();
    else waiting.push(run);
  });
}

async function requestJson(path) {
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const host of HOSTS) {
      let res;
      try {
        res = await fetch(host + path, {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        lastStatus = 0;
        continue;
      }
      if (res.ok) return res.json();
      lastStatus = res.status;
      if (res.status === 404) throw providerError('No price data was found for that stock.');
      if (res.status !== 429 && res.status < 500) {
        throw providerError(`The price service returned an error (${res.status}).`);
      }
    }
    if (attempt < 2) await sleep(700 * (attempt + 1));
  }
  console.error(`[priceProvider] ${path.split('?')[0]} failed (last status ${lastStatus || 'no response'})`);
  if (lastStatus === 429) {
    throw providerError(
      'Yahoo Finance is limiting requests from your connection right now (429). Wait a minute and try again.'
    );
  }
  throw providerError('The price service could not be reached. Try again in a moment.');
}

const getJson = (path) => limited(() => requestJson(path));

// London-listed stocks come back in pence (GBp / GBX). Convert to pounds.
function unit(currency) {
  if (currency === 'GBp' || currency === 'GBX') return { currency: 'GBP', factor: 0.01 };
  return { currency: currency || 'USD', factor: 1 };
}

async function fetchChart(symbol, range, interval) {
  const json = await getJson(
    `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`
  );
  const result = json?.chart?.result?.[0];
  if (!result) throw providerError(`No price found for ${symbol}.`);
  return result;
}

/** Live exchange rate: how many GBP one unit of `currency` is worth. */
function getFxRate(currency) {
  const cur = String(currency).toUpperCase();
  if (cur === 'GBP') return Promise.resolve(1);
  return memo(`fx:${cur}`, 5 * 60 * 1000, async () => {
    const result = await fetchChart(`${cur}GBP=X`, '1d', '5m');
    const rate = Number(result.meta?.regularMarketPrice);
    if (!Number.isFinite(rate) || rate <= 0) throw providerError(`No exchange rate found for ${cur} to GBP.`);
    return rate;
  });
}

/** Exchange-rate history over the same window as a price series. */
function getFxSeries(currency, rangeKey) {
  const cur = String(currency).toUpperCase();
  const cfg = RANGES[rangeKey] || RANGES['1d'];
  return memo(`fxseries:${cur}:${cfg.range}:${cfg.interval}`, cfg.ttl, async () => {
    const result = await fetchChart(`${cur}GBP=X`, cfg.range, cfg.interval);
    const times = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];
    const points = [];
    for (let i = 0; i < times.length; i++) {
      if (closes[i] != null && Number.isFinite(closes[i])) points.push({ t: times[i] * 1000, price: closes[i] });
    }
    return points;
  });
}

/** Latest price + today's change for one symbol, always in GBP. */
function getQuote(symbol) {
  const sym = String(symbol).toUpperCase();
  return memo(`quote:${sym}`, 60 * 1000, async () => {
    const result = await fetchChart(sym, '1d', '5m');
    const meta = result.meta || {};
    const { currency: nativeCurrency, factor } = unit(meta.currency);
    const raw = Number(meta.regularMarketPrice);
    if (!Number.isFinite(raw)) throw providerError(`No price found for ${sym}.`);

    const rate = await getFxRate(nativeCurrency);
    const price = raw * factor * rate;
    const prevRaw = Number(meta.chartPreviousClose ?? meta.previousClose);
    const previousClose = Number.isFinite(prevRaw) ? prevRaw * factor * rate : null;
    const change = previousClose != null ? price - previousClose : 0;

    return {
      symbol: sym,
      name: meta.longName || meta.shortName || sym,
      currency: 'GBP',
      nativeCurrency,
      nativePrice: raw * factor,
      price,
      previousClose,
      change,
      changePct: previousClose ? (change / previousClose) * 100 : 0,
      asOf: (meta.regularMarketTime || 0) * 1000,
    };
  });
}

/** Price history for one symbol in GBP: { currency, points: [{ t (ms), price }] }. */
function getSeries(symbol, rangeKey) {
  const sym = String(symbol).toUpperCase();
  const cfg = RANGES[rangeKey] || RANGES['1d'];
  return memo(`series:${sym}:${cfg.range}:${cfg.interval}`, cfg.ttl, async () => {
    const result = await fetchChart(sym, cfg.range, cfg.interval);
    const { currency: nativeCurrency, factor } = unit(result.meta?.currency);
    const times = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];
    let points = [];
    for (let i = 0; i < times.length; i++) {
      const close = closes[i];
      if (close == null || !Number.isFinite(close)) continue;
      points.push({ t: times[i] * 1000, price: close * factor });
    }
    if (!points.length) throw providerError(`No price history found for ${sym}.`);

    if (nativeCurrency !== 'GBP') {
      const rate = await getFxRate(nativeCurrency);
      let fx = [];
      try {
        fx = await getFxSeries(nativeCurrency, rangeKey);
      } catch {
        /* fall back to today's rate */
      }
      let j = 0;
      points = points.map((pt) => {
        let r = rate;
        if (fx.length) {
          while (j + 1 < fx.length && fx[j + 1].t <= pt.t) j++;
          r = fx[j].price;
        }
        return { t: pt.t, price: pt.price * r };
      });
    }
    return { currency: 'GBP', points };
  });
}

/** Search stocks/ETFs/crypto by name or ticker. */
function search(query) {
  const q = String(query).trim().slice(0, 60);
  return memo(`search:${q.toLowerCase()}`, 10 * 60 * 1000, async () => {
    try {
      const json = await getJson(
        `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0&listsCount=0`
      );
      const allowed = ['EQUITY', 'ETF', 'CRYPTOCURRENCY', 'MUTUALFUND'];
      return (json.quotes || [])
        .filter((x) => x.symbol && allowed.includes(x.quoteType))
        .map((x) => ({
          symbol: x.symbol,
          name: x.longname || x.shortname || x.symbol,
          exchange: x.exchDisp || x.exchange || '',
          type: x.quoteType,
        }));
    } catch (searchErr) {
      // Yahoo's search is often rate-limited while its price endpoint still works,
      // so treat what was typed as a ticker and check it directly.
      const guess = q.toUpperCase().replace(/\s+/g, '');
      if (/^[A-Z0-9.\-=^]{1,20}$/.test(guess)) {
        try {
          const quote = await getQuote(guess);
          return [{ symbol: quote.symbol, name: quote.name, exchange: 'Exact ticker', type: 'EQUITY' }];
        } catch {
          return [];
        }
      }
      throw searchErr;
    }
  });
}

const DAY_MS = 86400000;
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

async function fetchChartPeriod(symbol, from, to, interval) {
  const json = await getJson(
    `/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${from}&period2=${to}&interval=${interval}`
  );
  const result = json?.chart?.result?.[0];
  if (!result) throw providerError(`No price found for ${symbol}.`);
  return result;
}

/** Closest price at or before `whenMs`, in the symbol's own currency (pence already converted). */
async function barAt(symbol, whenMs) {
  // Yahoo keeps 5-minute bars for about 60 days; older than that only daily closes exist.
  const intraday = Date.now() - whenMs < 50 * DAY_MS;
  const result = await fetchChartPeriod(
    symbol,
    Math.floor((whenMs - (intraday ? 5 : 6) * DAY_MS) / 1000),
    Math.floor((whenMs + DAY_MS) / 1000),
    intraday ? '5m' : '1d'
  );
  const { currency, factor } = unit(result.meta?.currency);
  const times = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const points = [];
  for (let i = 0; i < times.length; i++) {
    if (closes[i] != null && Number.isFinite(closes[i])) points.push({ t: times[i] * 1000, price: closes[i] * factor });
  }
  if (!points.length) throw providerError(`No price found for ${symbol} around that date.`);

  let chosen = null;
  if (intraday) {
    for (const pt of points) {
      if (pt.t <= whenMs) chosen = pt;
      else break;
    }
  } else {
    const day = isoDay(whenMs);
    for (const pt of points) {
      if (isoDay(pt.t) <= day) chosen = pt;
      else break;
    }
  }
  chosen = chosen || points[0];
  return { price: chosen.price, t: chosen.t, currency, intraday };
}

/** Price (in GBP) of one symbol at a moment in the past. Within 20 minutes of now it is the live price. */
function getPriceAt(symbol, whenMs) {
  const sym = String(symbol).toUpperCase();
  if (whenMs >= Date.now() - 20 * 60 * 1000) {
    return getQuote(sym).then((q) => ({ price: q.price, asOf: q.asOf || Date.now(), kind: 'live' }));
  }
  const bucket = Math.floor(whenMs / (5 * 60 * 1000));
  return memo(`at:${sym}:${bucket}`, 60 * 60 * 1000, async () => {
    const bar = await barAt(sym, whenMs);
    let rate = 1;
    if (bar.currency !== 'GBP') rate = (await barAt(`${bar.currency}GBP=X`, whenMs)).price;
    return { price: bar.price * rate, asOf: bar.t, kind: bar.intraday ? 'intraday' : 'close' };
  });
}

export { getQuote, getSeries, getPriceAt, search, RANGES };