"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  merchantLiveLinkState,
  type MerchantLiveLinkState,
} from "@/lib/merchant/merchant-live-status";

type MerchantLiveStatusValue = {
  lastOkAt: number | null;
  lastErrorAt: number | null;
  pendingCount: number | null;
  linkState: MerchantLiveLinkState;
  reportPollOk: (pending?: number) => void;
  reportPollError: () => void;
};

const MerchantLiveStatusContext = createContext<MerchantLiveStatusValue | null>(null);

export function MerchantLiveStatusProvider({ children }: { children: ReactNode }) {
  const [lastOkAt, setLastOkAt] = useState<number | null>(null);
  const [lastErrorAt, setLastErrorAt] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  const reportPollOk = useCallback((pending?: number) => {
    const now = Date.now();
    setLastOkAt(now);
    if (typeof pending === "number") setPendingCount(pending);
    setTick((n) => n + 1);
  }, []);

  const reportPollError = useCallback(() => {
    setLastErrorAt(Date.now());
    setTick((n) => n + 1);
  }, []);

  const value = useMemo<MerchantLiveStatusValue>(() => {
    void tick;
    return {
      lastOkAt,
      lastErrorAt,
      pendingCount,
      linkState: merchantLiveLinkState({ lastOkAt, lastErrorAt }),
      reportPollOk,
      reportPollError,
    };
  }, [lastOkAt, lastErrorAt, pendingCount, reportPollOk, reportPollError, tick]);

  return (
    <MerchantLiveStatusContext.Provider value={value}>{children}</MerchantLiveStatusContext.Provider>
  );
}

export function useMerchantLiveStatus(): MerchantLiveStatusValue {
  const ctx = useContext(MerchantLiveStatusContext);
  if (!ctx) {
    return {
      lastOkAt: null,
      lastErrorAt: null,
      pendingCount: null,
      linkState: "unknown",
      reportPollOk: () => {},
      reportPollError: () => {},
    };
  }
  return ctx;
}
