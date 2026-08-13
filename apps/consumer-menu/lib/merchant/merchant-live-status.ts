import { MERCHANT_LIVE_POLL_FOREGROUND_MS } from "@/lib/orders/status-poll";

/** 포그라운드 폴링(~10s) 기준 — 2회+여유 지나면 stale */
export const MERCHANT_LIVE_STALE_MS = Math.max(MERCHANT_LIVE_POLL_FOREGROUND_MS * 2 + 8_000, 28_000);

export type MerchantLiveLinkState = "unknown" | "ok" | "stale" | "error";

export function merchantLiveLinkState(opts: {
  lastOkAt: number | null;
  lastErrorAt: number | null;
  nowMs?: number;
}): MerchantLiveLinkState {
  const now = opts.nowMs ?? Date.now();
  const { lastOkAt, lastErrorAt } = opts;
  if (lastOkAt == null && lastErrorAt == null) return "unknown";
  if (lastOkAt == null) return "error";
  if (lastErrorAt != null && lastErrorAt > lastOkAt) return "error";
  if (now - lastOkAt > MERCHANT_LIVE_STALE_MS) return "stale";
  return "ok";
}
