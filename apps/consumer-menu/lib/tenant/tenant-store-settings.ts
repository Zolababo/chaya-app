import "server-only";

import { cache } from "react";

import { parseTenantBillingPlan, type TenantBillingPlan } from "@/lib/tenant/tenant-billing-plan";
import { createConsumerSupabase } from "@/lib/supabase/create-consumer-client";
import { createServiceSupabase } from "@/lib/supabase/create-service-client";
import { withSupabaseReadRetry } from "@/lib/supabase/transient-retry";

const KST = "Asia/Seoul";

/** 기본 마이그레이션(20260601140000) 컬럼만 — 확장 컬럼 미적용 DB 폴백용 */
const TENANT_STORE_SETTINGS_CORE_SELECT = [
  "display_name",
  "logo_url",
  "intro",
  "orders_accepting",
  "break_start",
  "break_end",
].join(", ");

function isMissingStoreSettingsColumnError(error: { code?: string; message?: string }): boolean {
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.code === "42703" ||
    msg.includes("does not exist") ||
    msg.includes("column") && msg.includes("tenant_store_settings")
  );
}

export type TenantStoreSettings = {
  tenantSlug: string;
  displayName: string | null;
  logoUrl: string | null;
  intro: string | null;
  ordersAccepting: boolean;
  breakStart: string | null;
  breakEnd: string | null;
  /** KST HH:MM — 영업 시작 (안내) */
  businessOpen: string | null;
  /** KST HH:MM — 영업 마감 (안내, 자정 넘김 가능) */
  businessClose: string | null;
  /** KST HH:MM — 매출·손님 영업일 구분 (기본 04:00) */
  salesDayCutoff: string;
  kakaoAlimtalkLinkedAt: string | null;
  billingPlan: TenantBillingPlan;
  /** 주방 ESC/POS 브리지 출력 큐 사용 */
  kitchenPrintEnabled: boolean;
  /** 주문 큐 심플 모드(매장 공유) — 주 버튼 「다음 단계」 */
  orderFlowSimple: boolean;
};

function parseRow(tenantSlug: string, row: Record<string, unknown> | null): TenantStoreSettings {
  if (!row) {
    return {
      tenantSlug,
      displayName: null,
      logoUrl: null,
      intro: null,
      ordersAccepting: true,
      breakStart: null,
      breakEnd: null,
      businessOpen: null,
      businessClose: null,
      salesDayCutoff: "04:00",
      kakaoAlimtalkLinkedAt: null,
      billingPlan: "starter",
      kitchenPrintEnabled: false,
      orderFlowSimple: false,
    };
  }
  return {
    tenantSlug,
    displayName: typeof row.display_name === "string" ? row.display_name.trim() || null : null,
    logoUrl: typeof row.logo_url === "string" ? row.logo_url.trim() || null : null,
    intro: typeof row.intro === "string" ? row.intro.trim() || null : null,
    ordersAccepting: row.orders_accepting !== false,
    breakStart: typeof row.break_start === "string" ? row.break_start : null,
    breakEnd: typeof row.break_end === "string" ? row.break_end : null,
    businessOpen: typeof row.business_open === "string" ? row.business_open : null,
    businessClose: typeof row.business_close === "string" ? row.business_close : null,
    salesDayCutoff:
      typeof row.sales_day_cutoff === "string" && row.sales_day_cutoff.trim()
        ? row.sales_day_cutoff.trim()
        : "04:00",
    kakaoAlimtalkLinkedAt:
      typeof row.kakao_alimtalk_linked_at === "string" ? row.kakao_alimtalk_linked_at : null,
    billingPlan: parseTenantBillingPlan(row.billing_plan),
    kitchenPrintEnabled: row.kitchen_print_enabled === true,
    orderFlowSimple: row.order_flow_simple === true,
  };
}

export function isKakaoAlimtalkLinked(settings: TenantStoreSettings): boolean {
  return settings.kakaoAlimtalkLinkedAt != null && settings.kakaoAlimtalkLinkedAt.length > 0;
}

export const fetchTenantStoreSettings = cache(async function fetchTenantStoreSettings(
  tenantSlug: string,
): Promise<TenantStoreSettings> {
  const tenant = tenantSlug.trim();
  if (!tenant) {
    return parseRow("", null);
  }

  const client = createServiceSupabase() ?? createConsumerSupabase();
  if (!client) {
    return parseRow(tenant, null);
  }

  const fullSelect = await withSupabaseReadRetry(() =>
    client.from("tenant_store_settings").select("*").eq("tenant_slug", tenant).maybeSingle(),
  );

  if (!fullSelect.error) {
    return parseRow(tenant, (fullSelect.data as Record<string, unknown> | null) ?? null);
  }

  if (fullSelect.error.code === "42P01") {
    return parseRow(tenant, null);
  }

  if (isMissingStoreSettingsColumnError(fullSelect.error)) {
    const coreSelect = await withSupabaseReadRetry(() =>
      client
        .from("tenant_store_settings")
        .select(TENANT_STORE_SETTINGS_CORE_SELECT)
        .eq("tenant_slug", tenant)
        .maybeSingle(),
    );
    if (!coreSelect.error) {
      return parseRow(tenant, (coreSelect.data as Record<string, unknown> | null) ?? null);
    }
    console.error(
      "[fetchTenantStoreSettings] core fallback",
      coreSelect.error.code ?? "",
      coreSelect.error.message,
    );
    return parseRow(tenant, null);
  }

  console.error(
    "[fetchTenantStoreSettings]",
    fullSelect.error.code ?? "",
    fullSelect.error.message,
  );
  return parseRow(tenant, null);
});

function kstMinutesNow(nowMs = Date.now()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: KST,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(nowMs);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

function parseHm(raw: string | null): number | null {
  if (!raw) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 브레이크타임 구간이면 true (자정 넘김 미지원 — 당일 구간만). */
export function isWithinStoreBreakTime(settings: TenantStoreSettings, nowMs = Date.now()): boolean {
  const start = parseHm(settings.breakStart);
  const end = parseHm(settings.breakEnd);
  if (start == null || end == null || start === end) return false;
  const now = kstMinutesNow(nowMs);
  if (start < end) {
    return now >= start && now < end;
  }
  return now >= start || now < end;
}

/** 영업시간 미설정이면 true. open/close 둘 다 있을 때만 KST 구간 검사. */
export function isWithinStoreBusinessHours(
  settings: TenantStoreSettings,
  nowMs = Date.now(),
): boolean {
  const open = parseHm(settings.businessOpen);
  const close = parseHm(settings.businessClose);
  if (open == null || close == null) return true;
  if (open === close) return true;
  const now = kstMinutesNow(nowMs);
  if (open < close) {
    return now >= open && now < close;
  }
  return now >= open || now < close;
}

export function guestOrderAcceptanceBlock(
  settings: TenantStoreSettings,
  nowMs = Date.now(),
): "orders_closed" | "break_time" | null {
  if (!settings.ordersAccepting) return "orders_closed";
  if (!isWithinStoreBusinessHours(settings, nowMs)) return "orders_closed";
  if (isWithinStoreBreakTime(settings, nowMs)) return "break_time";
  return null;
}

export function canAcceptGuestOrdersNow(settings: TenantStoreSettings, nowMs = Date.now()): boolean {
  return guestOrderAcceptanceBlock(settings, nowMs) == null;
}
