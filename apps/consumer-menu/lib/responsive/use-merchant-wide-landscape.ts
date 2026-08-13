"use client";

import { useEffect, useState } from "react";

/**
 * 점주 2-pane(주문 목록|상세 등).
 * 태블릿 세로(768+)부터 — 폰 단일 열 유지. PC 가로는 globals 1024 규칙과 겹침.
 */
export const MERCHANT_WIDE_LANDSCAPE_MEDIA = "(min-width: 768px)";

/** @deprecated 이름 호환 — 실제로는 태블릿+ 폭 매칭 */
export function useMerchantWideLandscape(): boolean {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MERCHANT_WIDE_LANDSCAPE_MEDIA);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return matches;
}
