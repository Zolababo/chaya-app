"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { invalidateMerchantCacheForTenant } from "@/lib/merchant/merchant-client-cache";
import { useMerchantLiveStatus } from "@/lib/merchant/merchant-live-status-context";
import { useMerchantPendingCount } from "@/lib/merchant/merchant-pending-count-context";
import {
  MERCHANT_LIVE_POLL_BACKGROUND_MS,
  MERCHANT_LIVE_POLL_FOREGROUND_MS,
} from "@/lib/orders/status-poll";

type Props = {
  tenant: string;
};

/**
 * 점주앱 — summary JSON 폴링 (뱃지·연결 상태).
 * 적응형 주기 + 탭 복귀 시 즉시 1회. Wake Lock과 별개로 폴링 재개.
 */
export function MerchantLiveSync({ tenant }: Props) {
  const pathname = usePathname() ?? "";
  const { setPendingCount } = useMerchantPendingCount();
  const { reportPollOk, reportPollError } = useMerchantLiveStatus();
  const prevPendingRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    const tEnc = encodeURIComponent(tenant);
    const url = `/m/${tEnc}/live/summary`;
    let intervalId: number | null = null;

    const poll = async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
        if (!res.ok) {
          reportPollError();
          return;
        }
        const data = (await res.json()) as { pending?: number };
        const pending = typeof data.pending === "number" ? data.pending : 0;

        setPendingCount(pending);
        reportPollOk(pending);

        const pendingChanged =
          prevPendingRef.current != null && pending !== prevPendingRef.current;

        if (pendingChanged) {
          const path = pathnameRef.current;
          const onOrders = path.includes("/orders");
          const onDashboard = path.includes("/dashboard");
          if (onOrders) invalidateMerchantCacheForTenant(tenant, "orders");
          if (onDashboard) invalidateMerchantCacheForTenant(tenant, "dashboard");
        }

        prevPendingRef.current = pending;
      } catch {
        reportPollError();
      } finally {
        inFlightRef.current = false;
      }
    };

    const clearTimer = () => {
      if (intervalId != null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const armTimer = () => {
      clearTimer();
      const visible = typeof document !== "undefined" && document.visibilityState === "visible";
      const ms = visible ? MERCHANT_LIVE_POLL_FOREGROUND_MS : MERCHANT_LIVE_POLL_BACKGROUND_MS;
      intervalId = window.setInterval(() => {
        void poll();
      }, ms);
    };

    const onResume = () => {
      void poll();
      armTimer();
    };

    void poll();
    armTimer();

    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("focus", onResume);
    window.addEventListener("pageshow", onResume);

    return () => {
      clearTimer();
      document.removeEventListener("visibilitychange", onResume);
      window.removeEventListener("focus", onResume);
      window.removeEventListener("pageshow", onResume);
    };
  }, [reportPollError, reportPollOk, setPendingCount, tenant]);

  return null;
}
