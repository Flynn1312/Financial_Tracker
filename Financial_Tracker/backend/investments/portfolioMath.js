'use strict';

/**
 * Pure maths for the investments feature (no database, no network).
 * Cost basis uses the average-cost method.
 */

const round = (n, dp = 2) => {
  const f = 10 ** dp;
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
};
const pad2 = (n) => String(n).padStart(2, '0');

/** DATE column (Date object or 'YYYY-MM-DD' string) -> 'YYYY-MM-DD' */
function ymd(d) {
  if (d instanceof Date) return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  return String(d).slice(0, 10);
}

/** TIME column ('HH:MM' or 'HH:MM:SS') -> 'HH:MM:SS' */
function hms(t) {
  const s = String(t ?? '00:00:00');
  return s.length === 5 ? `${s}:00` : s.slice(0, 8);
}

const stamp = (row) =>
  new Date(`${ymd(row.Transaction_date)}T${hms(row.Transaction_time)}`).getTime();

const isBuy = (row) => String(row.Transaction_type).toUpperCase() === 'BUY';

function sortTransactions(rows) {
  return [...rows].sort((a, b) => stamp(a) - stamp(b) || a.Transaction_id - b.Transaction_id);
}

const EPS = 1e-6;

/**
 * Replays one stock's transactions (already sorted oldest -> newest).
 * Returns { ok:false } if a sell would take the holding below zero.
 * Otherwise { ok, qty, cost, realised, events:[{ ts, qty, cost }] } where events
 * is the running position after each transaction.
 */
function replay(rows) {
  let qty = 0;
  let cost = 0;
  let realised = 0;
  const events = [];

  for (const r of rows) {
    const q = Number(r.Quantity);
    const total = Number(r.Total_amount);

    if (isBuy(r)) {
      qty += q;
      cost += total;
    } else {
      if (q > qty + EPS) return { ok: false };
      const avg = qty > 0 ? cost / qty : 0;
      realised += total - avg * q;
      cost -= avg * q;
      qty -= q;
      if (qty < EPS) {
        qty = 0;
        cost = 0;
      }
    }
    events.push({ ts: stamp(r), qty, cost });
  }
  return { ok: true, qty, cost, realised, events };
}

/**
 * Portfolio value over time.
 * items: [{ events, points }]  (events from replay(), points = price series [{ t, price }])
 * Prices are forward-filled across the union of every stock's timestamps.
 */
function buildHistory(items) {
  const grid = [...new Set(items.flatMap((i) => i.points.map((p) => p.t)))].sort((a, b) => a - b);
  if (!grid.length) return [];
  const lastT = grid[grid.length - 1];
  const cursors = items.map(() => ({ pi: 0, ei: -1 }));
  const out = [];

  for (const t of grid) {
    let value = 0;
    let invested = 0;
    items.forEach((it, k) => {
      const c = cursors[k];
      while (c.pi + 1 < it.points.length && it.points[c.pi + 1].t <= t) c.pi++;
      // A transaction after the last price point is treated as happening at the last point.
      while (c.ei + 1 < it.events.length && Math.min(it.events[c.ei + 1].ts, lastT) <= t) c.ei++;
      if (c.ei < 0) return;
      const { qty, cost } = it.events[c.ei];
      value += qty * it.points[c.pi].price;
      invested += cost;
    });
    if (value > 0 || invested > 0) out.push({ t, value: round(value), invested: round(invested) });
  }
  return out;
}

/** Gain over the window, ignoring money the user added or withdrew during it. */
function summarise(points) {
  if (points.length < 2) return { gain: 0, gainPct: 0 };
  const a = points[0];
  const b = points[points.length - 1];
  const newMoney = b.invested - a.invested;
  const gain = b.value - a.value - newMoney;
  const base = a.value + Math.max(0, newMoney);
  return { gain: round(gain), gainPct: base > 0 ? round((gain / base) * 100) : 0 };
}

export { round, ymd, hms, pad2, stamp, isBuy, sortTransactions, replay, buildHistory, summarise };