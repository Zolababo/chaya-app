/**
 * 점주 고정 카운터 화면 — Screen Wake Lock.
 * 화면 켜짐만 보장; JS 폴링 유지와는 별개(복귀 시 강제 폴링은 MerchantLiveSync).
 */

type WakeLockSentinelLike = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: "release", listener: () => void) => void;
};

type WakeLockNavigator = Navigator & {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
};

let sentinel: WakeLockSentinelLike | null = null;
let desired = false;

export function isMerchantWakeLockSupported(): boolean {
  if (typeof navigator === "undefined") return false;
  return typeof (navigator as WakeLockNavigator).wakeLock?.request === "function";
}

async function acquire(): Promise<void> {
  if (!desired || typeof document === "undefined") return;
  if (document.visibilityState !== "visible") return;
  const api = (navigator as WakeLockNavigator).wakeLock;
  if (!api) return;
  if (sentinel && !sentinel.released) return;

  try {
    const next = await api.request("screen");
    sentinel = next;
    next.addEventListener("release", () => {
      if (sentinel === next) sentinel = null;
    });
  } catch {
    /* 권한·정책 거부 — UI는 헬스 스트립에서 안내 */
  }
}

export async function requestMerchantWakeLock(): Promise<void> {
  desired = true;
  await acquire();
}

export async function releaseMerchantWakeLock(): Promise<void> {
  desired = false;
  const cur = sentinel;
  sentinel = null;
  if (cur && !cur.released) {
    try {
      await cur.release();
    } catch {
      /* ignore */
    }
  }
}

/** visibility 복귀 시 재요청 */
export async function reacquireMerchantWakeLockIfNeeded(): Promise<void> {
  if (!desired) return;
  await acquire();
}

export function isMerchantWakeLockHeld(): boolean {
  return sentinel != null && !sentinel.released;
}
