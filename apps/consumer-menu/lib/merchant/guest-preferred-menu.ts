import {
  GUEST_PREFERRED_MENU_LOOKBACK_DAYS,
  GUEST_PREFERRED_MENU_MIN_LIFETIME_VISITS,
  GUEST_PREFERRED_MENU_MIN_SHARE,
  preferredMenuSinceIso,
} from "@/lib/merchant/guest-visit-policy";
import { parseOrderLinesForMenuAggregation } from "@/lib/orders/format-order-line-summary";

export type GuestPreferredMenuOrder = {
  items: unknown;
  completed_at?: string;
};

export type GuestPreferredMenuOptions = {
  /** null = 전체 기간 (`GUEST_PREFERRED_MENU_LOOKBACK_DAYS` 기본) */
  sinceIso?: string | null;
  /** 메뉴판에 없는 menu_id는 선호메뉴 미노출 */
  activeMenuIds?: ReadonlySet<string> | null;
};

export type GuestPreferredMenuResult = {
  menuId: string | null;
  menuName: string;
  topQuantity: number;
  totalQuantity: number;
  share: number;
};

type MenuQuantityBucket = {
  menuId: string | null;
  aggregateKey: string;
  displayName: string;
  quantity: number;
};

/** 집계 규칙: menu_id별 line quantity 합(복수 메뉴 주문 시 각 메뉴 개별 누적). */
function countMenuQuantitiesByMenuId(
  priorOrders: GuestPreferredMenuOrder[],
): Map<string, MenuQuantityBucket> {
  const buckets = new Map<string, MenuQuantityBucket>();
  for (const order of priorOrders) {
    for (const line of parseOrderLinesForMenuAggregation(order.items)) {
      const existing = buckets.get(line.aggregateKey);
      if (existing) {
        existing.quantity += line.quantity;
        if (line.name) existing.displayName = line.name;
      } else {
        buckets.set(line.aggregateKey, {
          menuId: line.menuId,
          aggregateKey: line.aggregateKey,
          displayName: line.name,
          quantity: line.quantity,
        });
      }
    }
  }
  return buckets;
}

function filterPriorOrders(
  priorOrders: GuestPreferredMenuOrder[],
  sinceIso: string | null,
): GuestPreferredMenuOrder[] {
  if (!sinceIso) return priorOrders;
  const sinceMs = Date.parse(sinceIso);
  if (!Number.isFinite(sinceMs)) return priorOrders;
  return priorOrders.filter((order) => {
    const at = order.completed_at;
    if (!at) return true;
    const ms = Date.parse(at);
    return Number.isFinite(ms) && ms >= sinceMs;
  });
}

/**
 * 이전 결제완료 주문에서 수량 합 기준 최다 메뉴 1개.
 * 동률 1위면 null.
 */
export function resolveGuestPreferredMenu(
  priorOrders: GuestPreferredMenuOrder[],
  opts?: GuestPreferredMenuOptions,
): GuestPreferredMenuResult | null {
  const sinceIso = opts?.sinceIso !== undefined ? opts.sinceIso : preferredMenuSinceIso();
  const scoped = filterPriorOrders(priorOrders, sinceIso);
  const buckets = countMenuQuantitiesByMenuId(scoped);
  if (buckets.size === 0) return null;

  let totalQuantity = 0;
  for (const bucket of buckets.values()) totalQuantity += bucket.quantity;
  if (totalQuantity <= 0) return null;

  const ranked = [...buckets.values()].sort((a, b) => {
    if (b.quantity !== a.quantity) return b.quantity - a.quantity;
    return a.displayName.localeCompare(b.displayName, "ko");
  });
  const top = ranked[0];
  if (!top) return null;

  if (ranked.length >= 2 && ranked[1]!.quantity === top.quantity) {
    return null;
  }

  return {
    menuId: top.menuId,
    menuName: top.displayName,
    topQuantity: top.quantity,
    totalQuantity,
    share: top.quantity / totalQuantity,
  };
}

function isPreferredMenuStillActive(
  candidate: GuestPreferredMenuResult,
  activeMenuIds: ReadonlySet<string> | null | undefined,
): boolean {
  if (!activeMenuIds || activeMenuIds.size === 0) return true;
  if (!candidate.menuId) return true;
  return activeMenuIds.has(candidate.menuId);
}

/** 3회+ 방문 & 최다 메뉴 비중 50%+ & 동률 없음 & (있으면) 메뉴판 존재. */
export function qualifyGuestPreferredMenu(
  visitNumber: number,
  priorOrders: GuestPreferredMenuOrder[],
  opts?: GuestPreferredMenuOptions,
): GuestPreferredMenuResult | null {
  if (visitNumber < GUEST_PREFERRED_MENU_MIN_LIFETIME_VISITS) return null;
  const candidate = resolveGuestPreferredMenu(priorOrders, opts);
  if (!candidate || candidate.share < GUEST_PREFERRED_MENU_MIN_SHARE) return null;
  if (!isPreferredMenuStillActive(candidate, opts?.activeMenuIds)) return null;
  return candidate;
}
