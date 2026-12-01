'use strict';

/**
 * Investments API.
 *
 *   import createInvestmentsRouter from './investments/investments.js';
 *   app.use('/api/investments', requireAuth, createInvestmentsRouter({ pool, getUsername }));
 *
 * pool        - a mysql2/promise pool connected to the `financialtracker` database
 * getUsername - async (req) => the `Username` string used in your tables for the signed-in user
 */

import express from 'express';
import * as provider from './priceProvider.js';
import { WATCHLIST } from './watchlist.js';
import { round, ymd, hms, pad2, sortTransactions, replay, buildHistory, summarise, isBuy } from './portfolioMath.js';

const num = (v) => Number(v) || 0;

function bad(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}

const wrap = (fn) => (req, res) =>
  fn(req, res).catch((err) => {
    console.error('[investments]', err.message);
    res
      .status(err.status || 500)
      .json({ error: err.expose ? err.message : 'Something went wrong. Please try again.' });
  });

function cleanSymbol(value) {
  const s = String(value || '').trim().toUpperCase();
  if (!/^[A-Z0-9.\-=^]{1,20}$/.test(s)) throw bad('That does not look like a valid ticker symbol.');
  return s;
}

function groupBy(rows, key) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r[key])) map.set(r[key], []);
    map.get(r[key]).push(r);
  }
  return map;
}

function nowParts() {
  const d = new Date();
  return { date: ymd(d), time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` };
}

// Market-watch prices are shared by every user and cached for a few minutes.
let watchCache = { exp: 0, promise: null };

export default function createInvestmentsRouter({ pool, getUsername }) {
  const router = express.Router();
  router.use(express.json());

  router.use(async (req, res, next) => {
    try {
      req.username = await getUsername(req);
      if (!req.username) return res.status(401).json({ error: 'Please sign in again.' });
      next();
    } catch (err) {
      next(err);
    }
  });

  // ---------- helpers that need the database ----------

  async function quotesFor(symbols) {
    const unique = [...new Set(symbols)];
    const settled = await Promise.allSettled(unique.map((s) => provider.getQuote(s)));
    const map = new Map();
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') map.set(unique[i], r.value);
    });
    return map;
  }

  /** Keeps one "latest price" row per ticker for each user in the `stocks` table. */
  async function saveSnapshot(username, quote) {
    const { date, time } = nowParts();
    const price = round(quote.price, 4);
    const [existing] = await pool.query(
      'SELECT stock_id FROM stocks WHERE Username = ? AND Abbreviation = ? LIMIT 1',
      [username, quote.symbol]
    );
    if (existing.length) {
      await pool.query(
        'UPDATE stocks SET Company = ?, Currency = ?, `Date` = ?, `Time` = ?, Cost_per_unit = ? WHERE stock_id = ?',
        [quote.name.slice(0, 100), quote.currency, date, time, price, existing[0].stock_id]
      );
    } else {
      await pool.query(
        'INSERT INTO stocks (Username, Company, Abbreviation, Currency, `Date`, `Time`, Cost_per_unit) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [username, quote.name.slice(0, 100), quote.symbol, quote.currency, date, time, price]
      );
    }
  }

  /** Recomputes a user's holding in one stock from their transactions. Returns false if invalid. */
  async function rebuildHolding(conn, username, symbol, company) {
    const [rows] = await conn.query(
      'SELECT * FROM investment_transactions WHERE Username = ? AND Abbreviation = ?',
      [username, symbol]
    );
    const result = replay(sortTransactions(rows));
    if (!result.ok) return false;

    const [existing] = await conn.query(
      'SELECT Investment_id, Current_worth FROM investments WHERE Username = ? AND Abbreviation = ? LIMIT 1',
      [username, symbol]
    );

    if (result.qty <= 0) {
      if (existing.length) await conn.query('DELETE FROM investments WHERE Investment_id = ?', [existing[0].Investment_id]);
      return true;
    }

    const qty = round(result.qty, 6);
    const cost = round(result.cost, 2);
    if (existing.length) {
      await conn.query('UPDATE investments SET Amount = ?, Buy_in_cost = ? WHERE Investment_id = ?', [
        qty,
        cost,
        existing[0].Investment_id,
      ]);
    } else {
      await conn.query(
        'INSERT INTO investments (Username, Company, Abbreviation, Amount, Current_worth, Buy_in_cost) VALUES (?, ?, ?, ?, ?, ?)',
        [username, (company || symbol).slice(0, 100), symbol, qty, cost, cost]
      );
    }
    return true;
  }

  // ---------- stock search & tracked stocks ----------

  router.get(
    '/search',
    wrap(async (req, res) => {
      const q = String(req.query.q || '').trim();
      if (q.length < 1) return res.json({ results: [] });
      res.json({ results: await provider.search(q) });
    })
  );

  router.get(
    '/stocks',
    wrap(async (req, res) => {
      const [rows] = await pool.query(
        'SELECT stock_id, Company, Abbreviation, Currency, Cost_per_unit FROM stocks WHERE Username = ? ORDER BY Company',
        [req.username]
      );
      const seen = new Map();
      rows.forEach((r) => {
        if (!seen.has(r.Abbreviation)) seen.set(r.Abbreviation, r);
      });
      const list = [...seen.values()];

      const quotes = await quotesFor(list.map((r) => r.Abbreviation));
      await Promise.all([...quotes.values()].map((q) => saveSnapshot(req.username, q).catch(() => {})));

      res.json({
        stocks: list.map((r) => {
          const q = quotes.get(r.Abbreviation);
          return {
            symbol: r.Abbreviation,
            company: q?.name || r.Company,
            currency: q?.currency || r.Currency,
            price: q ? q.price : num(r.Cost_per_unit) || null,
            change: q ? q.change : null,
            changePct: q ? q.changePct : null,
            stale: !q,
            asOf: q?.asOf || null,
          };
        }),
      });
    })
  );

  router.post(
    '/stocks',
    wrap(async (req, res) => {
      const symbol = cleanSymbol(req.body?.symbol);
      const quote = await provider.getQuote(symbol);
      await saveSnapshot(req.username, quote);
      res.status(201).json({ symbol: quote.symbol, company: quote.name, currency: quote.currency, price: quote.price });
    })
  );

  router.delete(
    '/stocks/:symbol',
    wrap(async (req, res) => {
      const symbol = cleanSymbol(req.params.symbol);
      const [held] = await pool.query(
        'SELECT 1 FROM investments WHERE Username = ? AND Abbreviation = ? AND Amount > 0 LIMIT 1',
        [req.username, symbol]
      );
      if (held.length) throw bad(`You still hold ${symbol}, so it can't be removed from your tracked stocks.`, 409);
      await pool.query('DELETE FROM stocks WHERE Username = ? AND Abbreviation = ?', [req.username, symbol]);
      res.json({ ok: true });
    })
  );

  // ---------- price on a given date (auto-fills the transaction form) ----------

  router.get(
    '/price-on',
    wrap(async (req, res) => {
      const symbol = cleanSymbol(req.query.symbol);
      const date = String(req.query.date || '');
      const probe = new Date(`${date}T00:00:00`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(probe.getTime()) || ymd(probe) !== date) {
        throw bad('That date is not valid.');
      }
      const timeRaw = String(req.query.time || '12:00');
      if (!/^\d{2}:\d{2}(:\d{2})?$/.test(timeRaw)) throw bad('That time is not valid.');
      const when = new Date(`${date}T${hms(timeRaw)}`).getTime();
      if (Number.isNaN(when)) throw bad('That date is not valid.');

      const found = await provider.getPriceAt(symbol, Math.min(when, Date.now()));
      res.json({ price: found.price, asOf: found.asOf, kind: found.kind, currency: 'GBP' });
    })
  );

  // ---------- market watch (list is set in watchlist.js, shared by all users) ----------

  router.get(
    '/watchlist',
    wrap(async (req, res) => {
      if (!watchCache.promise || watchCache.exp < Date.now()) {
        const promise = (async () => {
          const settled = await Promise.allSettled(WATCHLIST.map((s) => provider.getQuote(s)));
          return settled
            .filter((r) => r.status === 'fulfilled')
            .map((r) => ({
              symbol: r.value.symbol,
              name: r.value.name,
              price: r.value.price,
              changePct: r.value.changePct,
              asOf: r.value.asOf || null,
            }));
        })();
        const entry = { exp: Date.now() + 3 * 60 * 1000, promise };
        watchCache = entry;
        promise
          .then((items) => {
            if (!items.length) entry.exp = 0; // don't cache a total failure
          })
          .catch(() => {
            entry.exp = 0;
          });
      }
      const items = await watchCache.promise;
      if (!items.length) throw bad('Market prices are unavailable right now. Try again in a minute.', 502);
      res.json({ items, updatedAt: Date.now() });
    })
  );

  // ---------- portfolio ----------

  router.get(
    '/portfolio',
    wrap(async (req, res) => {
      const u = req.username;
      const [[holdRows], [txRows]] = await Promise.all([
        pool.query('SELECT * FROM investments WHERE Username = ? AND Amount > 0', [u]),
        pool.query('SELECT * FROM investment_transactions WHERE Username = ?', [u]),
      ]);

      const quotes = await quotesFor(holdRows.map((r) => r.Abbreviation));
      const txBySymbol = groupBy(txRows, 'Abbreviation');
      const lastCurrency = (symbol) => {
        const rows = sortTransactions(txBySymbol.get(symbol) || []);
        return rows.length ? rows[rows.length - 1].Currency : 'GBP';
      };

      const holdings = holdRows.map((r) => {
        const symbol = r.Abbreviation;
        const q = quotes.get(symbol);
        const quantity = num(r.Amount);
        const cost = num(r.Buy_in_cost);
        const price = q ? q.price : quantity ? num(r.Current_worth) / quantity : 0;
        const worth = round(quantity * price);
        const profit = round(worth - cost);
        return {
          id: r.Investment_id,
          symbol,
          company: q?.name || r.Company,
          currency: q?.currency || lastCurrency(symbol),
          quantity,
          cost: round(cost),
          avgCost: quantity ? cost / quantity : 0,
          price,
          dayChangePct: q ? q.changePct : 0,
          dayProfit: q ? round(quantity * q.change) : 0,
          worth,
          profit,
          profitPct: cost > 0 ? round((profit / cost) * 100) : 0,
          stale: !q,
          asOf: q?.asOf || null,
        };
      });

      // Keep the stored Current_worth column fresh.
      await Promise.all(
        holdings
          .filter((h) => !h.stale)
          .map((h) => pool.query('UPDATE investments SET Current_worth = ? WHERE Investment_id = ?', [h.worth, h.id]))
      ).catch(() => {});

      const totals = new Map();
      const bucket = (cur) => {
        if (!totals.has(cur)) totals.set(cur, { currency: cur, worth: 0, cost: 0, dayProfit: 0, realised: 0 });
        return totals.get(cur);
      };
      holdings.forEach((h) => {
        const t = bucket(h.currency);
        t.worth += h.worth;
        t.cost += h.cost;
        t.dayProfit += h.dayProfit;
      });
      for (const [symbol, rows] of txBySymbol) {
        const r = replay(sortTransactions(rows));
        if (r.ok && Math.abs(r.realised) > 0.004) bucket(lastCurrency(symbol)).realised += r.realised;
      }

      const totalsOut = [...totals.values()]
        .map((t) => {
          const profit = t.worth - t.cost;
          return {
            currency: t.currency,
            worth: round(t.worth),
            cost: round(t.cost),
            profit: round(profit),
            profitPct: t.cost > 0 ? round((profit / t.cost) * 100) : 0,
            dayProfit: round(t.dayProfit),
            realised: round(t.realised),
          };
        })
        .sort((a, b) => b.worth - a.worth);

      holdings.sort((a, b) => b.worth - a.worth);
      res.json({ holdings, totals: totalsOut, updatedAt: Date.now() });
    })
  );

  // ---------- transactions ----------

  router.get(
    '/transactions',
    wrap(async (req, res) => {
      const [rows] = await pool.query(
        'SELECT * FROM investment_transactions WHERE Username = ? ORDER BY Transaction_date DESC, Transaction_time DESC, Transaction_id DESC',
        [req.username]
      );
      res.json({
        transactions: rows.map((r) => ({
          id: r.Transaction_id,
          symbol: r.Abbreviation,
          company: r.Company,
          type: isBuy(r) ? 'BUY' : 'SELL',
          quantity: num(r.Quantity),
          price: num(r.Price_per_unit),
          total: num(r.Total_amount),
          currency: r.Currency,
          date: ymd(r.Transaction_date),
          time: hms(r.Transaction_time).slice(0, 5),
        })),
      });
    })
  );

  router.post(
    '/transactions',
    wrap(async (req, res) => {
      const body = req.body || {};
      const symbol = cleanSymbol(body.symbol);

      const type = String(body.type || '').toUpperCase();
      if (!['BUY', 'SELL'].includes(type)) throw bad('Choose whether this was a buy or a sell.');

      const quantity = round(Number(body.quantity), 6);
      const price = round(Number(body.price), 4);
      if (!(quantity > 0)) throw bad('Enter how many units you bought or sold.');
      if (!(price > 0)) throw bad('Enter the price per unit.');
      if (quantity > 1e9 || price > 1e9) throw bad('Those numbers look too large.');

      const now = nowParts();
      const date = String(body.date || now.date);
      const probe = new Date(`${date}T00:00:00`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(probe.getTime()) || ymd(probe) !== date) {
        throw bad('That date is not valid.');
      }
      if (date > now.date) throw bad("A transaction can't be dated in the future.");

      const timeRaw = String(body.time || now.time);
      if (!/^\d{2}:\d{2}(:\d{2})?$/.test(timeRaw)) throw bad('That time is not valid.');
      const time = hms(timeRaw);

      const quote = await provider.getQuote(symbol); // also confirms the ticker exists
      const total = round(quantity * price, 2);

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [result] = await conn.query(
          `INSERT INTO investment_transactions
             (Username, Company, Abbreviation, Transaction_type, Quantity, Price_per_unit, Total_amount, Currency, Transaction_date, Transaction_time)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [req.username, quote.name.slice(0, 100), symbol, type, quantity, price, total, quote.currency, date, time]
        );
        const ok = await rebuildHolding(conn, req.username, symbol, quote.name);
        if (!ok) {
          await conn.rollback();
          throw bad(`You can't sell more ${symbol} than you owned at that point.`);
        }
        await conn.commit();
        saveSnapshot(req.username, quote).catch(() => {});
        res.status(201).json({ ok: true, id: result.insertId });
      } catch (err) {
        await conn.rollback().catch(() => {});
        throw err;
      } finally {
        conn.release();
      }
    })
  );

  router.delete(
    '/transactions/:id',
    wrap(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) throw bad('Invalid transaction.');

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.query(
          'SELECT Abbreviation, Company FROM investment_transactions WHERE Transaction_id = ? AND Username = ?',
          [id, req.username]
        );
        if (!rows.length) throw bad('Transaction not found.', 404);

        await conn.query('DELETE FROM investment_transactions WHERE Transaction_id = ?', [id]);
        const ok = await rebuildHolding(conn, req.username, rows[0].Abbreviation, rows[0].Company);
        if (!ok) {
          await conn.rollback();
          throw bad("That purchase can't be deleted because later sales depend on it. Delete those first.");
        }
        await conn.commit();
        res.json({ ok: true });
      } catch (err) {
        await conn.rollback().catch(() => {});
        throw err;
      } finally {
        conn.release();
      }
    })
  );

  // ---------- portfolio history for the chart ----------

  router.get(
    '/history',
    wrap(async (req, res) => {
      const rangeKey = ['1d', '1w', '1m'].includes(req.query.range) ? req.query.range : '1d';
      const [txRows] = await pool.query('SELECT * FROM investment_transactions WHERE Username = ?', [req.username]);
      const empty = { range: rangeKey, currency: null, currencies: [], points: [], gain: 0, gainPct: 0 };
      if (!txRows.length) return res.json(empty);

      const txBySymbol = groupBy(txRows, 'Abbreviation');
      const symbols = [...txBySymbol.keys()];
      const settled = await Promise.allSettled(symbols.map((s) => provider.getSeries(s, rangeKey)));

      const items = [];
      settled.forEach((r, i) => {
        if (r.status !== 'fulfilled') return;
        const replayed = replay(sortTransactions(txBySymbol.get(symbols[i])));
        if (!replayed.ok) return;
        items.push({ currency: r.value.currency, events: replayed.events, points: r.value.points });
      });
      if (!items.length) return res.json(empty);

      const currencies = [...new Set(items.map((i) => i.currency))];
      const requested = String(req.query.currency || '').toUpperCase();
      const currency = currencies.includes(requested)
        ? requested
        : currencies.includes('GBP')
        ? 'GBP'
        : currencies[0];

      const points = buildHistory(items.filter((i) => i.currency === currency));
      res.json({ range: rangeKey, currency, currencies, points, ...summarise(points) });
    })
  );

  return router;
}