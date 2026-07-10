import "server-only";

import { randomBytes } from "node:crypto";

import { merchantLoginUrl } from "@/lib/merchant/merchant-access";
import { merchantLoginUsesSms } from "@/lib/merchant/merchant-login-mode";
import { normalizeKrPhoneToE164 } from "@/lib/merchant/phone-e164-kr";
import { recordMerchantAuditEvent } from "@/lib/merchant/record-merchant-audit";
import { CHAYA_MENU_SELECT_FULL } from "@/lib/menus/chaya-menus-select";
import { patchTenantStoreSettings } from "@/lib/tenant/patch-tenant-store-settings";
import { normalizeTenantSlug } from "@/lib/tenant/tenant-slug";
import { createServiceSupabase } from "@/lib/supabase/create-service-client";
import { createSupabaseServerClient } from "@/lib/supabase/create-server-session-client";
import { merchantTablesPrintHref } from "@/lib/merchant/merchant-table-qr-batch";

const MENU_TEMPLATE_TENANT = process.env.OPS_QUICK_OPEN_MENU_TEMPLATE?.trim() || "demo";
const MAX_MENUS_COPY = 24;

export type QuickOpenSuccess = {
  ok: true;
  tenantSlug: string;
  storeName: string;
  loginUrl: string;
  guestUrl: string;
  tablesUrl: string;
  printUrl: string;
  menuCount: number;
  tableCode: string;
  credential:
    | { channel: "email"; email: string; password: string }
    | { channel: "phone"; phone: string };
};

export type QuickOpenFailure = {
  ok: false;
  code: string;
  message: string;
};

export type QuickOpenResult = QuickOpenSuccess | QuickOpenFailure;

function siteBase(): string | null {
  return process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") || null;
}

function abs(path: string): string {
  const base = siteBase();
  return base ? `${base}${path}` : path;
}

function randomToken(len: number): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += alphabet[bytes[i]! % alphabet.length]!;
  }
  return out;
}

async function isSlugTaken(client: NonNullable<ReturnType<typeof createServiceSupabase>>, slug: string): Promise<boolean> {
  const { count, error } = await client
    .from("merchant_tenant_members")
    .select("id", { count: "exact", head: true })
    .eq("tenant_slug", slug);
  if (error) return true;
  return (count ?? 0) > 0;
}

async function allocateTenantSlug(
  client: NonNullable<ReturnType<typeof createServiceSupabase>>,
  slugHint: string,
): Promise<string | null> {
  const normalized = slugHint.trim() ? normalizeTenantSlug(slugHint) : null;
  if (normalized && !(await isSlugTaken(client, normalized))) return normalized;

  for (let i = 0; i < 10; i++) {
    const slug = `s-${randomToken(6)}`;
    if (!(await isSlugTaken(client, slug))) return slug;
  }
  return null;
}

function pickMenuFields(row: Record<string, unknown>) {
  return {
    name: row.name,
    description: row.description ?? null,
    price: row.price,
    category: row.category ?? null,
    imageUrl: row.imageUrl ?? null,
    sort_order: row.sort_order ?? 0,
    is_sold_out: row.is_sold_out === true,
    is_todays_pick: row.is_todays_pick === true,
    is_store_recommended: row.is_store_recommended === true,
    options_json: row.options_json ?? null,
    translations_json: row.translations_json ?? null,
  };
}

async function copyTemplateMenus(
  client: NonNullable<ReturnType<typeof createServiceSupabase>>,
  tenantSlug: string,
): Promise<number> {
  const { data, error } = await client
    .from("ChayaMenus")
    .select(CHAYA_MENU_SELECT_FULL)
    .eq("tenant_slug", MENU_TEMPLATE_TENANT)
    .order("sort_order", { ascending: true })
    .limit(MAX_MENUS_COPY);

  if (error || !data?.length) return 0;

  const rows = data.map((row) => ({
    tenant_slug: tenantSlug,
    ...pickMenuFields(row as Record<string, unknown>),
  }));

  const { error: insertErr } = await client.from("ChayaMenus").insert(rows);
  if (insertErr) {
    console.error("[quickOpen] menu copy", insertErr.code, insertErr.message);
    return 0;
  }
  return rows.length;
}

async function ensureTable01(
  client: NonNullable<ReturnType<typeof createServiceSupabase>>,
  tenantSlug: string,
): Promise<string | null> {
  const code = "01";
  const { data: existing } = await client
    .from("tenant_tables")
    .select("id")
    .eq("tenant_slug", tenantSlug)
    .eq("table_code", code)
    .maybeSingle();

  if (existing) return code;

  const { error } = await client.from("tenant_tables").insert({
    tenant_slug: tenantSlug,
    table_code: code,
    label: null,
    sort_order: 1,
    is_active: true,
  });

  if (error) {
    console.error("[quickOpen] table insert", error.code, error.message);
    return null;
  }
  return code;
}

export async function quickOpenStoreForOps(input: {
  storeName: string;
  slugHint?: string;
  email?: string;
  phone?: string;
  actorUserId: string;
}): Promise<QuickOpenResult> {
  const storeName = input.storeName.trim();
  if (storeName.length < 2) {
    return { ok: false, code: "bad_store_name", message: "가게 이름을 2글자 이상 입력해 주세요." };
  }

  const service = createServiceSupabase();
  if (!service) {
    return { ok: false, code: "no_service", message: "서버 설정(SUPABASE_SERVICE_ROLE_KEY)이 없습니다." };
  }

  const tenantSlug = await allocateTenantSlug(service, input.slugHint ?? "");
  if (!tenantSlug) {
    return { ok: false, code: "slug_failed", message: "매장 주소(슬러그)를 만들지 못했습니다. 다시 시도해 주세요." };
  }

  const useSms = merchantLoginUsesSms();
  let userId = "";
  let credential: QuickOpenSuccess["credential"];

  if (useSms) {
    const phone = normalizeKrPhoneToE164(String(input.phone ?? "").trim());
    if (!phone) {
      return { ok: false, code: "bad_phone", message: "휴대폰 번호를 확인해 주세요. (예: 01012345678)" };
    }
    const { data: nu, error: authErr } = await service.auth.admin.createUser({
      phone,
      phone_confirm: true,
    });
    if (authErr || !nu?.user) {
      return {
        ok: false,
        code: "invite_failed",
        message: "계정 생성에 실패했습니다. 이미 등록된 번호일 수 있습니다.",
      };
    }
    userId = nu.user.id;
    credential = { channel: "phone", phone };
  } else {
    const email = String(input.email ?? "").trim().toLowerCase();
    const password = randomToken(8);
    if (!email || password.length < 6) {
      return { ok: false, code: "bad_email", message: "이메일을 확인해 주세요." };
    }
    const { data: nu, error: authErr } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (authErr || !nu?.user) {
      return {
        ok: false,
        code: "invite_failed",
        message: "계정 생성에 실패했습니다. 이미 가입된 이메일일 수 있습니다.",
      };
    }
    userId = nu.user.id;
    credential = { channel: "email", email, password };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    try {
      await service.auth.admin.deleteUser(userId);
    } catch {
      /* ignore */
    }
    return { ok: false, code: "no_session", message: "세션 문제로 저장하지 못했습니다. 다시 로그인해 주세요." };
  }

  const insertExtras =
    credential.channel === "phone"
      ? { invite_phone: credential.phone, invite_email: null }
      : { invite_phone: null, invite_email: credential.email };

  const { error: insertErr } = await supabase.from("merchant_tenant_members").insert({
    user_id: userId,
    tenant_slug: tenantSlug,
    role: "owner",
    approved_at: new Date().toISOString(),
    ...insertExtras,
  });

  if (insertErr) {
    try {
      await service.auth.admin.deleteUser(userId);
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      code: "insert_failed",
      message: "매장 연결 저장에 실패했습니다. 같은 계정이 다른 가게에 묶여 있을 수 있습니다.",
    };
  }

  const settings = await patchTenantStoreSettings(tenantSlug, { display_name: storeName });
  if (!settings.ok) {
    console.error("[quickOpen] display_name patch failed", tenantSlug);
  }

  const menuCount = await copyTemplateMenus(service, tenantSlug);
  const tableCode = (await ensureTable01(service, tenantSlug)) ?? "01";

  void recordMerchantAuditEvent({
    tenantSlug,
    actorUserId: input.actorUserId,
    action: "ops.quick_open_store",
    detail: {
      store_name: storeName,
      menu_count: menuCount,
      table_code: tableCode,
      channel: credential.channel,
    },
  });

  const enc = encodeURIComponent(tenantSlug);
  const dashboardPath = `/m/${enc}/dashboard`;
  return {
    ok: true,
    tenantSlug,
    storeName,
    loginUrl: abs(merchantLoginUrl(dashboardPath)),
    guestUrl: abs(`/t/${enc}`),
    tablesUrl: abs(`/m/${enc}/tables`),
    printUrl: abs(merchantTablesPrintHref(tenantSlug, [tableCode])),
    menuCount,
    tableCode,
    credential,
  };
}
