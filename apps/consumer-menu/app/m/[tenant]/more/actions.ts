"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getMerchantTenantActionAccess } from "@/lib/merchant/merchant-access";
import {
  canManageMerchantHours,
  canManageMerchantStoreProfile,
} from "@/lib/merchant/merchant-role-capabilities";
import { recordMerchantAuditEvent } from "@/lib/merchant/record-merchant-audit";
import { pickUploadedMenuImageUrl } from "@/lib/menus/upload-menu-image";
import { patchTenantStoreSettings } from "@/lib/tenant/patch-tenant-store-settings";
import { createServiceSupabase } from "@/lib/supabase/create-service-client";

const MAX_NAME = 80;
const MAX_URL = 2048;

function moreUrl(tenant: string, section: "store" | "hours", query?: Record<string, string>): never {
  const t = encodeURIComponent(tenant);
  const base = `/m/${t}/more/${section}`;
  if (!query || Object.keys(query).length === 0) redirect(base);
  const sp = new URLSearchParams(query);
  redirect(`${base}?${sp.toString()}`);
}

function trim(raw: FormDataEntryValue | null, max: number): string {
  return String(raw ?? "").trim().slice(0, max);
}

function parseHm(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  return /^\d{2}:\d{2}$/.test(v) ? v : null;
}

async function upsertSettings(
  tenant: string,
  patch: Record<string, unknown>,
  actorUserId: string,
  auditAction: string,
): Promise<{ ok: true } | { ok: false; code: string }> {
  const result = await patchTenantStoreSettings(tenant, patch);
  if (!result.ok) {
    return { ok: false, code: result.code };
  }

  void recordMerchantAuditEvent({
    tenantSlug: tenant,
    actorUserId,
    action: auditAction,
    detail: patch,
  });

  return { ok: true };
}

export async function updateMerchantStoreProfileFromForm(formData: FormData): Promise<void> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageMerchantStoreProfile(access.role)) {
    moreUrl(String(formData.get("tenant_slug") ?? ""), "store", { e: "forbidden" });
  }

  const display_name = trim(formData.get("display_name"), MAX_NAME);
  if (!display_name) {
    moreUrl(access.tenant, "store", { e: "empty_name" });
  }
  const clearLogo = formData.get("clear_logo") === "1";
  const patchLogo = clearLogo || formData.has("logo_url");

  const client = createServiceSupabase();
  if (!client) {
    moreUrl(access.tenant, "store", { e: "no_service" });
  }

  const patch: Record<string, unknown> = {
    display_name,
  };

  if (patchLogo) {
    let logo_url = trim(formData.get("logo_url"), MAX_URL);

    const logoFile = formData.get("logo_file");
    if (logoFile instanceof File && logoFile.size > 0) {
      const proxy = new FormData();
      proxy.set("file", logoFile);
      const uploaded = await pickUploadedMenuImageUrl(client, proxy, access.tenant);
      if (!uploaded.ok) {
        const detail = encodeURIComponent(uploaded.message.slice(0, 120));
        moreUrl(access.tenant, "store", { e: "logo_upload", d: detail });
      }
      if (uploaded.url) logo_url = uploaded.url;
    } else if (clearLogo) {
      logo_url = "";
    }

    patch.logo_url = logo_url || null;
  }

  const result = await upsertSettings(
    access.tenant,
    patch,
    access.userId,
    "store_profile_update",
  );

  if (!result.ok) {
    moreUrl(access.tenant, "store", { e: result.code });
  }

  const tenantEnc = encodeURIComponent(access.tenant);
  revalidatePath(`/m/${tenantEnc}`, "layout");
  revalidatePath(`/m/${tenantEnc}/more/store`);
  revalidatePath(`/t/${tenantEnc}`, "layout");

  moreUrl(access.tenant, "store", { ok: "saved" });
}

export async function updateMerchantHoursFromForm(formData: FormData): Promise<void> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageMerchantHours(access.role)) {
    moreUrl(String(formData.get("tenant_slug") ?? ""), "hours", { e: "forbidden" });
  }

  const orders_accepting = formData.get("orders_accepting") === "on";
  const break_start = parseHm(trim(formData.get("break_start"), 5));
  const break_end = parseHm(trim(formData.get("break_end"), 5));
  const business_open = parseHm(trim(formData.get("business_open"), 5));
  const business_close = parseHm(trim(formData.get("business_close"), 5));
  const sales_day_cutoff =
    parseHm(trim(formData.get("sales_day_cutoff"), 5)) ?? "04:00";

  const result = await upsertSettings(
    access.tenant,
    {
      orders_accepting,
      break_start,
      break_end,
      business_open,
      business_close,
      sales_day_cutoff,
    },
    access.userId,
    "store_hours_update",
  );

  if (!result.ok) {
    moreUrl(access.tenant, "hours", { e: result.code });
  }
  moreUrl(access.tenant, "hours", { ok: "saved" });
}

/** 설정 바텀시트 — 페이지 이동 없이 영업 상태만 변경 */
export async function toggleMerchantOrdersAcceptingInline(
  formData: FormData,
): Promise<{ ok: true; accepting: boolean } | { ok: false; code: string }> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageMerchantHours(access.role)) {
    return { ok: false, code: "forbidden" };
  }

  const next = formData.get("next_accepting") === "true";
  const result = await upsertSettings(
    access.tenant,
    { orders_accepting: next },
    access.userId,
    next ? "orders_accepting_on" : "orders_accepting_off",
  );

  if (!result.ok) {
    return { ok: false, code: result.code };
  }

  revalidatePath(`/m/${encodeURIComponent(access.tenant)}`, "layout");
  return { ok: true, accepting: next };
}

/** 설정 바텀시트 — 브레이크타임만 저장 (영업 상태 유지) */
export async function updateMerchantBreakTimeInline(
  formData: FormData,
): Promise<
  | { ok: true; breakStart: string | null; breakEnd: string | null }
  | { ok: false; code: string }
> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageMerchantHours(access.role)) {
    return { ok: false, code: "forbidden" };
  }

  const break_start = parseHm(trim(formData.get("break_start"), 5));
  const break_end = parseHm(trim(formData.get("break_end"), 5));

  if ((break_start && !break_end) || (!break_start && break_end)) {
    return { ok: false, code: "invalid_break" };
  }

  const result = await upsertSettings(
    access.tenant,
    { break_start, break_end },
    access.userId,
    "store_break_update",
  );

  if (!result.ok) {
    return { ok: false, code: result.code };
  }

  revalidatePath(`/m/${encodeURIComponent(access.tenant)}`, "layout");
  return { ok: true, breakStart: break_start, breakEnd: break_end };
}

/** 설정 바텀시트 — 영업 시간·영업일 마감만 저장 */
export async function updateMerchantBusinessHoursInline(
  formData: FormData,
): Promise<
  | {
      ok: true;
      businessOpen: string | null;
      businessClose: string | null;
      salesDayCutoff: string;
    }
  | { ok: false; code: string }
> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageMerchantHours(access.role)) {
    return { ok: false, code: "forbidden" };
  }

  const business_open = parseHm(trim(formData.get("business_open"), 5));
  const business_close = parseHm(trim(formData.get("business_close"), 5));
  const sales_day_cutoff = parseHm(trim(formData.get("sales_day_cutoff"), 5));
  if (!sales_day_cutoff) {
    return { ok: false, code: "invalid_hours" };
  }

  const result = await upsertSettings(
    access.tenant,
    { business_open, business_close, sales_day_cutoff },
    access.userId,
    "store_business_hours_update",
  );

  if (!result.ok) {
    return { ok: false, code: result.code };
  }

  revalidatePath(`/m/${encodeURIComponent(access.tenant)}`, "layout");
  return {
    ok: true,
    businessOpen: business_open,
    businessClose: business_close,
    salesDayCutoff: sales_day_cutoff,
  };
}

export async function toggleMerchantOrdersAcceptingFromForm(formData: FormData): Promise<void> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageMerchantHours(access.role)) {
    moreUrl(String(formData.get("tenant_slug") ?? ""), "hours", { e: "forbidden" });
  }

  const next = formData.get("next_accepting") === "true";
  const result = await upsertSettings(
    access.tenant,
    { orders_accepting: next },
    access.userId,
    next ? "orders_accepting_on" : "orders_accepting_off",
  );

  if (!result.ok) {
    moreUrl(access.tenant, "hours", { e: result.code });
  }
  moreUrl(access.tenant, "hours", { ok: next ? "open" : "closed" });
}
