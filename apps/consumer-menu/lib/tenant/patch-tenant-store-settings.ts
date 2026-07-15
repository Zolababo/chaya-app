import "server-only";

import { createServiceSupabase } from "@/lib/supabase/create-service-client";

export type PatchTenantStoreSettingsResult =
  | { ok: true }
  | { ok: false; code: "no_service" | "bad_tenant" | "db" };

/**
 * `tenant_store_settings` 부분 갱신 — upsert 대신 update/insert + select 검증.
 * (service role 전용 · RLS 우회)
 */
export async function patchTenantStoreSettings(
  tenantSlug: string,
  patch: Record<string, unknown>,
): Promise<PatchTenantStoreSettingsResult> {
  const tenant = tenantSlug.trim();
  if (!tenant) return { ok: false, code: "bad_tenant" };
  if (Object.keys(patch).length === 0) return { ok: true };

  const client = createServiceSupabase();
  if (!client) return { ok: false, code: "no_service" };

  const row = { ...patch, updated_at: new Date().toISOString() };

  const { data: existing, error: readErr } = await client
    .from("tenant_store_settings")
    .select("tenant_slug")
    .eq("tenant_slug", tenant)
    .maybeSingle();

  if (readErr) {
    console.error("[patchTenantStoreSettings] read", readErr.code ?? "", readErr.message);
    return { ok: false, code: "db" };
  }

  let written: Record<string, unknown> | null = null;
  let writeErr: { code?: string; message?: string } | null = null;

  if (existing) {
    const { data, error } = await client
      .from("tenant_store_settings")
      .update(row)
      .eq("tenant_slug", tenant)
      .select("display_name, logo_url")
      .maybeSingle();
    written = (data as Record<string, unknown> | null) ?? null;
    writeErr = error;
  } else {
    const { data, error } = await client
      .from("tenant_store_settings")
      .insert({
        tenant_slug: tenant,
        orders_accepting: true,
        ...row,
      })
      .select("display_name, logo_url")
      .maybeSingle();
    written = (data as Record<string, unknown> | null) ?? null;
    writeErr = error;
  }

  if (writeErr) {
    console.error("[patchTenantStoreSettings] write", writeErr.code ?? "", writeErr.message);
    return { ok: false, code: "db" };
  }

  if (!written) {
    console.error("[patchTenantStoreSettings] write returned no row", tenant);
    return { ok: false, code: "db" };
  }

  if ("display_name" in patch) {
    const expected =
      typeof patch.display_name === "string" ? patch.display_name.trim() || null : null;
    const actual =
      typeof written.display_name === "string" ? written.display_name.trim() || null : null;
    if (expected !== actual) {
      console.error("[patchTenantStoreSettings] display_name verify failed", {
        tenant,
        expected,
        actual,
      });
      return { ok: false, code: "db" };
    }
  }

  if ("logo_url" in patch) {
    const expected =
      typeof patch.logo_url === "string" ? patch.logo_url.trim() || null : null;
    const actual = typeof written.logo_url === "string" ? written.logo_url.trim() || null : null;
    if (expected !== actual) {
      console.error("[patchTenantStoreSettings] logo_url verify failed", {
        tenant,
        expected,
        actual,
      });
      return { ok: false, code: "db" };
    }
  }

  return { ok: true };
}
