import type { CurrencyCode, CurrencyPreference, Language } from "./types";

const UNIT_LABELS: Record<Language, Record<"d" | "h" | "m" | "s", readonly [string, string]>> = {
  en: {
    d: ["day", "days"],
    h: ["hour", "hours"],
    m: ["minute", "minutes"],
    s: ["second", "seconds"],
  },
  id: {
    d: ["hari", "hari"],
    h: ["jam", "jam"],
    m: ["menit", "menit"],
    s: ["detik", "detik"],
  },
};

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(Math.round(tokens));
}

export function formatContext(tokens: number | undefined): string {
  if (tokens === undefined || tokens <= 0) return "—";
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number.isInteger(millions) ? millions.toFixed(2) : millions.toFixed(2)}M`;
  }
  return `${Math.round(tokens / 1000).toFixed(2)}k`;
}

export function resolveCurrency(preference: CurrencyPreference, appLocale: string): CurrencyCode {
  if (preference === "USD" || preference === "IDR") return preference;
  return appLocale.toLowerCase().startsWith("id") ? "IDR" : "USD";
}

function usdFractionDigits(amount: number): number {
  const abs = Math.abs(amount);
  if (abs === 0) return 2;
  if (abs >= 0.1) return 2;
  if (abs >= 0.01) return 3;
  return 4;
}

/** Formats a USD amount with the host's locale-aware number formatter. */
export function formatUsd(amount: number, i18n: I18nService): string {
  return i18n.Number(amount, {
    style: "currency",
    currency: "USD",
    maxFraction: usdFractionDigits(amount),
  });
}

export function formatMoney(
  rupiah: number,
  currency: CurrencyCode,
  usdIdrRate: number,
  i18n: I18nService,
): string {
  if (currency === "USD" && usdIdrRate > 0) {
    return formatUsd(rupiah / usdIdrRate, i18n);
  }
  return i18n.Number(Math.round(rupiah), {
    style: "currency",
    currency: "IDR",
    maxFraction: 0,
  });
}

function durationPart(value: number, unit: "d" | "h" | "m" | "s", language: Language): string {
  const [one, many] = UNIT_LABELS[language][unit];
  return `${value} ${value === 1 ? one : many}`;
}

/** Compact human duration: "2 days 4 hours", "3 hours 12 minutes", "45 seconds". */
export function formatElapsed(ms: number, language: Language): string {
  if (!Number.isFinite(ms) || ms <= 0) return language === "id" ? "sekarang" : "now";
  if (ms < 1000) return language === "id" ? "sekarang" : "now";
  let rest = Math.floor(ms / 1000);
  const days = Math.floor(rest / 86_400);
  rest -= days * 86_400;
  const hours = Math.floor(rest / 3_600);
  rest -= hours * 3_600;
  const minutes = Math.floor(rest / 60);
  const seconds = rest - minutes * 60;
  if (days > 0) {
    const day = durationPart(days, "d", language);
    return hours > 0 ? `${day} ${durationPart(hours, "h", language)}` : day;
  }
  if (hours > 0) {
    const hour = durationPart(hours, "h", language);
    return minutes > 0 ? `${hour} ${durationPart(minutes, "m", language)}` : hour;
  }
  if (minutes > 0) {
    const minute = durationPart(minutes, "m", language);
    return seconds > 0 ? `${minute} ${durationPart(seconds, "s", language)}` : minute;
  }
  return durationPart(seconds, "s", language);
}

export function formatElapsedSince(
  at: number | undefined,
  now: number,
  language: Language,
): string {
  if (!at || at <= 0) return language === "id" ? "sekarang" : "now";
  return formatElapsed(Math.max(0, now - at), language);
}
