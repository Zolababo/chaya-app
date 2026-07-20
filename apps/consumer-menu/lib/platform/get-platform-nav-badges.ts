import "server-only";

import { unstable_cache } from "next/cache";

import { getPlatformDashboardSnapshot } from "@/lib/platform/platform-analytics";
import { listPlatformStores } from "@/lib/platform/list-platform-stores";

export type PlatformNavBadges = {
  alertCount: number;
  atRiskCount: number;
};

async function computePlatformNavBadges(): Promise<PlatformNavBadges> {
  const [snapshot, storesRes] = await Promise.all([
    getPlatformDashboardSnapshot(),
    listPlatformStores(),
  ]);

  const alertCount = snapshot.ok
    ? snapshot.alerts.filter((a) => a.severity === "urgent").length
    : 0;
  const atRiskCount = storesRes.ok ? storesRes.stores.filter((s) => s.atRisk).length : 0;

  return { alertCount, atRiskCount };
}

const getPlatformNavBadgesCached = unstable_cache(
  computePlatformNavBadges,
  ["platform-nav-badges"],
  { revalidate: 30, tags: ["platform-nav-badges"] },
);

/** 사이드바·탑바 배지용 — 30초 서버 캐시 (태그: platform-nav-badges) */
export async function getPlatformNavBadges(): Promise<PlatformNavBadges> {
  return getPlatformNavBadgesCached();
}
