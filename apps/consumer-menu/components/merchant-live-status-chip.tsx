"use client";

import { useEffect, useState } from "react";

import { useMerchantLiveStatus } from "@/lib/merchant/merchant-live-status-context";
import type { MerchantLiveLinkState } from "@/lib/merchant/merchant-live-status";

function labelFor(state: MerchantLiveLinkState, ageSec: number | null): string {
  switch (state) {
    case "ok":
      return ageSec == null ? "연결됨" : `${ageSec}초 전 갱신`;
    case "stale":
      return "갱신 지연";
    case "error":
      return "연결 끊김";
    default:
      return "연결 확인 중";
  }
}

function classFor(state: MerchantLiveLinkState): string {
  switch (state) {
    case "ok":
      return "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400";
    case "stale":
      return "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200";
    case "error":
      return "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300";
    default:
      return "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300";
  }
}

function dotFor(state: MerchantLiveLinkState): string {
  switch (state) {
    case "ok":
      return "bg-emerald-500";
    case "stale":
      return "bg-amber-500";
    case "error":
      return "bg-red-500";
    default:
      return "bg-zinc-400";
  }
}

/** 장식용 「실시간」 대신 폴링 성공 시각 기반 연결 칩 */
export function MerchantLiveStatusChip() {
  const { lastOkAt, linkState } = useMerchantLiveStatus();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, []);

  const ageSec =
    lastOkAt != null ? Math.max(0, Math.floor((now - lastOkAt) / 1000)) : null;

  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${classFor(linkState)}`}
      title="주문 목록은 주기적으로 서버에서 가져옵니다"
    >
      <span
        className={`h-[5px] w-[5px] rounded-full ${dotFor(linkState)} ${linkState === "ok" ? "animate-pulse" : ""}`}
      />
      {labelFor(linkState, ageSec)}
    </span>
  );
}
