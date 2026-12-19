import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

export interface MarketCandle {
  time: number; // unix ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

type AllowedSymbol = 'XAUUSD' | 'EURUSD' | 'GBPUSD' | 'USDJPY' | 'BTCUSDT' | 'ETHUSDT';
type AllowedInterval = '15m' | '1h' | '4h' | '1d';

interface SymbolConfig {
  displayName: string;
  category: 'gold' | 'forex' | 'crypto';
  decimals: number;
  yahooTicker?: string;
  binanceSymbol?: string;
  okxInstId?: string;
}

const SYMBOL_CONFIG: Record<AllowedSymbol, SymbolConfig> = {
  XAUUSD: {
    displayName: '黄金 XAU/USD',
    category: 'gold',
    decimals: 2,
    yahooTicker: 'GC=F',
    binanceSymbol: 'PAXGUSDT',
  },
  BTCUSDT: {
    displayName: '比特币 BTC/USDT',
    category: 'crypto',
    decimals: 1,
    binanceSymbol: 'BTCUSDT',
    okxInstId: 'BTC-USDT',
  },
  ETHUSDT: {
    displayName: '以太坊 ETH/USDT',
    category: 'crypto',
    decimals: 2,
    binanceSymbol: 'ETHUSDT',
    okxInstId: 'ETH-USDT',
  },
  EURUSD: {
    displayName: '欧元 EUR/USD',
    category: 'forex',
    decimals: 5,
    yahooTicker: 'EURUSD=X',
  },
  GBPUSD: {
    displayName: '英镑 GBP/USD',
    category: 'forex',
    decimals: 5,
    yahooTicker: 'GBPUSD=X',
  },
  USDJPY: {
    displayName: '日元 USD/JPY',
    category: 'forex',
    decimals: 3,
    yahooTicker: 'JPY=X',
  },
};

const ALLOWED_INTERVALS = new Set<AllowedInterval>(['15m', '1h', '4h', '1d']);

interface CacheEntry {
  expiresAt: number;
  payload: {
    symbol: AllowedSymbol;
    displayName: string;
    category: string;
    interval: AllowedInterval;
    decimals: number;
    sourceLabel: string;
    candles: MarketCandle[];
  };
}

const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function sanitizeCandles(raw: MarketCandle[]): MarketCandle[] {
  const clean: MarketCandle[] = [];
  let prevTime = -1;
  for (const c of raw) {
    if (
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close) ||
      c.open <= 0 ||
      c.high <= 0 ||
      c.low <= 0 ||
      c.close <= 0
    ) {
      continue;
    }
    if (c.time <= prevTime) continue;
    prevTime = c.time;
    const high = Math.max(c.high, c.open, c.close);
    const low = Math.min(c.low, c.open, c.close);
    clean.push({
      time: c.time,
      open: c.open,
      high,
      low,
      close: c.close,
      volume: Number.isFinite(c.volume) && c.volume >= 0 ? c.volume : 0,
    });
  }
  return clean;
}

function aggregate4h(candles: MarketCandle[]): MarketCandle[] {
  const buckets = new Map<number, MarketCandle>();
  const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
  for (const c of candles) {
    const bucketTime = Math.floor(c.time / FOUR_HOURS_MS) * FOUR_HOURS_MS;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, { ...c, time: bucketTime });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchFromBinance(symbol: string, interval: AllowedInterval): Promise<MarketCandle[]> {
  const url = new URL('https://api.binance.com/api/v3/klines');
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('interval', interval);
  url.searchParams.set('limit', '600');

  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'SMCTrainer/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Binance HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) {
    throw new Error('Unexpected Binance response');
  }
  const raw: MarketCandle[] = data.map((row) => {
    const arr = row as (string | number)[];
    return {
      time: Number(arr[0]),
      open: Number(arr[1]),
      high: Number(arr[2]),
      low: Number(arr[3]),
      close: Number(arr[4]),
      volume: Number(arr[5]),
    };
  });
  return sanitizeCandles(raw);
}

async function fetchFromOkx(instId: string, interval: AllowedInterval): Promise<MarketCandle[]> {
  const barMap: Record<AllowedInterval, string> = {
    '15m': '15m',
    '1h': '1H',
    '4h': '4H',
    '1d': '1D',
  };
  const url = new URL('https://www.okx.com/api/v5/market/candles');
  url.searchParams.set('instId', instId);
  url.searchParams.set('bar', barMap[interval]);
  url.searchParams.set('limit', '300');

  const res = await fetch(url.toString(), {
    headers: { 'User-Agent': 'SMCTrainer/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`OKX HTTP ${res.status}`);
  }
  const body = (await res.json()) as { data?: (string | number)[][] };
  if (!Array.isArray(body?.data)) {
    throw new Error('Unexpected OKX response');
  }
  const raw: MarketCandle[] = body.data
    .map((arr) => ({
      time: Number(arr[0]),
      open: Number(arr[1]),
      high: Number(arr[2]),
      low: Number(arr[3]),
      close: Number(arr[4]),
      volume: Number(arr[5]),
    }))
    .reverse();
  return sanitizeCandles(raw);
}

async function fetchFromYahoo(ticker: string, interval: AllowedInterval): Promise<MarketCandle[]> {
  const yahooIntervalMap: Record<AllowedInterval, string> = {
    '15m': '15m',
    '1h': '1h',
    '4h': '1h', // aggregated locally into 4h bars
    '1d': '1d',
  };
  const rangeMap: Record<AllowedInterval, string> = {
    '15m': '20d',
    '1h': '60d',
    '4h': '120d',
    '1d': '2y',
  };

  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`);
  url.searchParams.set('interval', yahooIntervalMap[interval]);
  url.searchParams.set('range', rangeMap[interval]);

  const res = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; SMCTrainer/1.0)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Yahoo HTTP ${res.status}`);
  }
  const body = (await res.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: (number | null)[];
            high?: (number | null)[];
            low?: (number | null)[];
            close?: (number | null)[];
            volume?: (number | null)[];
          }>;
        };
      }>;
    };
  };

  const result = body?.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const quote = result?.indicators?.quote?.[0];
  if (!Array.isArray(timestamps) || !quote) {
    throw new Error('Unexpected Yahoo response');
  }

  const raw: MarketCandle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    if (o == null || h == null || l == null || c == null) continue;
    raw.push({
      time: timestamps[i] * 1000,
      open: Number(o),
      high: Number(h),
      low: Number(l),
      close: Number(c),
      volume: Number(quote.volume?.[i] ?? 0),
    });
  }

  const cleaned = sanitizeCandles(raw);
  return interval === '4h' ? aggregate4h(cleaned) : cleaned;
}

async function resolveMarketHistory(symbol: AllowedSymbol, interval: AllowedInterval) {
  const cfg = SYMBOL_CONFIG[symbol];
  const errors: string[] = [];

  if (cfg.category === 'crypto') {
    if (cfg.binanceSymbol) {
      try {
        const candles = await fetchFromBinance(cfg.binanceSymbol, interval);
        if (candles.length >= 60) {
          return { candles, sourceLabel: 'Binance 历史现货' };
        }
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
    if (cfg.okxInstId) {
      try {
        const candles = await fetchFromOkx(cfg.okxInstId, interval);
        if (candles.length >= 60) {
          return { candles, sourceLabel: 'OKX 历史现货' };
        }
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
  } else {
    if (cfg.yahooTicker) {
      try {
        const candles = await fetchFromYahoo(cfg.yahooTicker, interval);
        if (candles.length >= 60) {
          return {
            candles: candles.slice(-600),
            sourceLabel:
              cfg.category === 'gold'
                ? 'COMEX 黄金期货 (GC=F)'
                : 'Yahoo 外汇现货行情',
          };
        }
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
    // Fallback for gold via PAXG spot gold token
    if (symbol === 'XAUUSD' && cfg.binanceSymbol) {
      try {
        const candles = await fetchFromBinance(cfg.binanceSymbol, interval);
        if (candles.length >= 60) {
          return { candles, sourceLabel: 'PAXG 现货黄金锚定' };
        }
      } catch (e) {
        errors.push((e as Error).message);
      }
    }
  }

  throw new Error(`Unable to fetch market data (${errors.join('; ')})`);
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/market-symbols', (_req: Request, res: Response) => {
    const list = (Object.keys(SYMBOL_CONFIG) as AllowedSymbol[]).map((symbol) => ({
      symbol,
      displayName: SYMBOL_CONFIG[symbol].displayName,
      category: SYMBOL_CONFIG[symbol].category,
      decimals: SYMBOL_CONFIG[symbol].decimals,
    }));
    res.json({ symbols: list, intervals: Array.from(ALLOWED_INTERVALS) });
  });

  app.get('/api/market-history', async (req: Request, res: Response) => {
    const rawSymbol = String(req.query.symbol ?? 'BTCUSDT').toUpperCase();
    const rawInterval = String(req.query.interval ?? '1h').toLowerCase();

    if (!(rawSymbol in SYMBOL_CONFIG)) {
      res.status(400).json({ error: '不支持的交易品种' });
      return;
    }
    if (!ALLOWED_INTERVALS.has(rawInterval as AllowedInterval)) {
      res.status(400).json({ error: '不支持的 K 线周期' });
      return;
    }

    const symbol = rawSymbol as AllowedSymbol;
    const interval = rawInterval as AllowedInterval;
    const cacheKey = `${symbol}:${interval}`;
    const cached = cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    try {
      const { candles, sourceLabel } = await resolveMarketHistory(symbol, interval);
      const cfg = SYMBOL_CONFIG[symbol];
      const payload = {
        symbol,
        displayName: cfg.displayName,
        category: cfg.category,
        interval,
        decimals: cfg.decimals,
        sourceLabel,
        candles,
      };
      cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
      res.json(payload);
    } catch (err) {
      console.error('market-history error:', err);
      res.status(502).json({
        error: '暂时无法获取该品种历史行情，请稍后重试或切换其他品种。',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
