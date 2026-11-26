// ponytail: frankfurter v2 only. Add open.er-api as fallback if rate-limited.
import { homedir } from "node:os";
import { join } from "node:path";

export const Currencies = [
  "AED",
  "AFN",
  "ALL",
  "AMD",
  "ANG",
  "AOA",
  "ARS",
  "AUD",
  "AWG",
  "AZN",
  "BAM",
  "BBD",
  "BDT",
  "BHD",
  "BIF",
  "BMD",
  "BND",
  "BOB",
  "BRL",
  "BSD",
  "BTN",
  "BWP",
  "BYN",
  "BZD",
  "CAD",
  "CDF",
  "CHF",
  "CLP",
  "CMD",
  "CNH",
  "CNY",
  "COP",
  "CRC",
  "CUP",
  "CVE",
  "CZK",
  "DJF",
  "DKK",
  "DOP",
  "DZD",
  "EGP",
  "ERN",
  "ETB",
  "EUR",
  "FJD",
  "FKP",
  "GBP",
  "GEL",
  "GGP",
  "GHS",
  "GIP",
  "GMD",
  "GNF",
  "GTQ",
  "GYD",
  "HKD",
  "HNL",
  "HTG",
  "HUF",
  "IDR",
  "ILS",
  "IMP",
  "INR",
  "IQD",
  "IRR",
  "ISK",
  "JEP",
  "JMD",
  "JOD",
  "JPY",
  "KES",
  "KGS",
  "KHR",
  "KMF",
  "KPW",
  "KRW",
  "KWD",
  "KYD",
  "KZT",
  "LAK",
  "LBP",
  "LKR",
  "LRD",
  "LSL",
  "LYD",
  "MAD",
  "MDL",
  "MGA",
  "MKD",
  "MMK",
  "MNT",
  "MOP",
  "MRU",
  "MUR",
  "MVR",
  "MWK",
  "MXN",
  "MYR",
  "MZN",
  "NAD",
  "NGN",
  "NIO",
  "NOK",
  "NPR",
  "NZD",
  "OMR",
  "PAB",
  "PEN",
  "PGK",
  "PHP",
  "PKR",
  "PLN",
  "PYG",
  "QAR",
  "RON",
  "RSD",
  "RUB",
  "RWF",
  "SAR",
  "SBD",
  "SCR",
  "SDG",
  "SEK",
  "SGD",
  "SHP",
  "SLE",
  "SOS",
  "SRD",
  "SSP",
  "STN",
  "SVC",
  "SYP",
  "SZL",
  "THB",
  "TJS",
  "TMT",
  "TND",
  "TOP",
  "TRY",
  "TTD",
  "TWD",
  "TZS",
  "UAH",
  "UGX",
  "USD",
  "UYU",
  "UZS",
  "VES",
  "VND",
  "VUV",
  "WST",
  "XAF",
  "XCD",
  "XCG",
  "XDR",
  "XOF",
  "XPF",
  "YER",
  "ZAR",
  "ZMW",
  "ZWG",
] as const;

export type Currency = (typeof Currencies)[number];

const FRANKFURTER = "https://api.frankfurter.dev/v2/rates";
const CACHE_TTL_MS = 60 * 60 * 1000;

interface RateCache {
  date: string;
  exp: number;
  rates: Record<string, number>;
}

function cachePath(): string {
  return join(homedir(), ".config", "opencode", "ockq", "rates.json");
}

async function readCache(): Promise<RateCache | undefined> {
  try {
    const data = (await Bun.file(cachePath()).json()) as RateCache | undefined;
    if (!data || data.exp < Date.now()) return undefined;
    return data;
  } catch {}
  return undefined;
}

async function fetchLiveRate(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<number | undefined> {
  try {
    const url = new URL(FRANKFURTER);
    url.searchParams.set("base", from);
    const res = await fetch(url, { signal });
    if (!res.ok) return undefined;
    const body = (await res.json()) as Array<{
      date?: string;
      base?: string;
      quote?: string;
      rate?: number;
    }>;
    const hit = body.find((e) => e.quote === to);
    if (hit?.rate === undefined) return undefined;
    const cache: RateCache = {
      date: hit.date ?? new Date().toISOString().slice(0, 10),
      exp: Date.now() + CACHE_TTL_MS,
      rates: Object.fromEntries(
        body.flatMap((e) =>
          e.quote !== undefined && e.rate !== undefined ? [[e.quote, e.rate]] : [],
        ),
      ),
    };
    await Bun.write(cachePath(), JSON.stringify(cache));
    return hit.rate;
  } catch {}
  return undefined;
}

export async function toUSD(
  amount: number,
  from: string,
  fallback: Record<string, number> | undefined,
  signal?: AbortSignal,
): Promise<number> {
  const upper = from.toUpperCase();
  if (upper === "USD") return amount;
  const cached = await readCache();
  if (cached?.rates[upper] !== undefined) return amount * (cached.rates[upper] as number);
  const live = await fetchLiveRate(upper, "USD", signal);
  if (live !== undefined) return amount * live;
  const fb = fallback?.[upper];
  return fb === undefined ? amount : amount * fb;
}

export function formatMoney(amount: number, currency: string): string {
  if (currency.toUpperCase() === "IDR") return `Rp ${Math.round(amount).toLocaleString("id-ID")}`;
  return `$${amount.toFixed(2)}`;
}
