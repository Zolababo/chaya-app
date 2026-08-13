"use client";

import { useEffect } from "react";

import {
  reacquireMerchantWakeLockIfNeeded,
  releaseMerchantWakeLock,
  requestMerchantWakeLock,
} from "@/lib/merchant/merchant-wake-lock";

/** 점주 테넌트 레이아웃 — 고정 카운터 화면이 잠들지 않도록 Wake Lock 유지. */
export function MerchantWakeLock() {
  useEffect(() => {
    void requestMerchantWakeLock();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void reacquireMerchantWakeLockIfNeeded();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void releaseMerchantWakeLock();
    };
  }, []);

  return null;
}
