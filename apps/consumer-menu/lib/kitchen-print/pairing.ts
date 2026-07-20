import "server-only";

import {
  generateKitchenDeviceToken,
  generateKitchenPairingCode,
  hashKitchenPrintSecret,
} from "@/lib/kitchen-print/crypto";
import { createServiceSupabase } from "@/lib/supabase/create-service-client";

const PAIRING_TTL_MS = 10 * 60 * 1000;

export async function createKitchenPairingCode(
  tenantSlug: string,
): Promise<{ ok: true; code: string; expiresAt: string } | { ok: false; code: string }> {
  const tenant = tenantSlug.trim();
  if (!tenant) return { ok: false, code: "bad_tenant" };
  const client = createServiceSupabase();
  if (!client) return { ok: false, code: "no_service" };

  const code = generateKitchenPairingCode();
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();

  const { error } = await client.from("kitchen_print_pairing_codes").insert({
    tenant_slug: tenant,
    code_hash: hashKitchenPrintSecret(code),
    expires_at: expiresAt,
  });

  if (error) {
    console.error("[createKitchenPairingCode]", error.code ?? "", error.message);
    return { ok: false, code: "db" };
  }
  return { ok: true, code, expiresAt };
}

export async function consumeKitchenPairingCode(input: {
  code: string;
  deviceName?: string;
}): Promise<
  | { ok: true; deviceToken: string; tenantSlug: string; deviceId: string }
  | { ok: false; code: string }
> {
  const raw = input.code.replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(raw)) return { ok: false, code: "bad_code" };

  const client = createServiceSupabase();
  if (!client) return { ok: false, code: "no_service" };

  const codeHash = hashKitchenPrintSecret(raw);
  const now = new Date().toISOString();

  const { data: rows, error } = await client
    .from("kitchen_print_pairing_codes")
    .select("id, tenant_slug, expires_at, consumed_at")
    .eq("code_hash", codeHash)
    .is("consumed_at", null)
    .gt("expires_at", now)
    .limit(1);

  if (error) {
    console.error("[consumeKitchenPairingCode] select", error.code ?? "", error.message);
    return { ok: false, code: "db" };
  }
  const row = Array.isArray(rows) && rows[0] ? (rows[0] as Record<string, unknown>) : null;
  if (!row || typeof row.id !== "string" || typeof row.tenant_slug !== "string") {
    return { ok: false, code: "invalid_or_expired" };
  }

  const { data: consumed, error: consumeErr } = await client
    .from("kitchen_print_pairing_codes")
    .update({ consumed_at: now })
    .eq("id", row.id)
    .is("consumed_at", null)
    .select("id")
    .maybeSingle();

  if (consumeErr || !consumed) {
    return { ok: false, code: "invalid_or_expired" };
  }

  const deviceToken = generateKitchenDeviceToken();
  const name = (input.deviceName?.trim() || "주방 프린터").slice(0, 80);

  const { data: device, error: deviceErr } = await client
    .from("kitchen_print_devices")
    .insert({
      tenant_slug: row.tenant_slug,
      name,
      device_token_hash: hashKitchenPrintSecret(deviceToken),
      status: "active",
      last_seen_at: now,
    })
    .select("id")
    .single();

  if (deviceErr || !device) {
    console.error("[consumeKitchenPairingCode] device", deviceErr?.code ?? "", deviceErr?.message);
    return { ok: false, code: "db" };
  }

  const deviceId = (device as { id?: unknown }).id;
  if (typeof deviceId !== "string") return { ok: false, code: "db" };

  return {
    ok: true,
    deviceToken,
    tenantSlug: row.tenant_slug,
    deviceId,
  };
}

export async function revokeKitchenPrintDevice(
  tenantSlug: string,
  deviceId: string,
): Promise<{ ok: true } | { ok: false; code: string }> {
  const client = createServiceSupabase();
  if (!client) return { ok: false, code: "no_service" };

  const { error } = await client
    .from("kitchen_print_devices")
    .update({ status: "revoked" })
    .eq("id", deviceId)
    .eq("tenant_slug", tenantSlug.trim())
    .eq("status", "active");

  if (error) {
    console.error("[revokeKitchenPrintDevice]", error.code ?? "", error.message);
    return { ok: false, code: "db" };
  }
  return { ok: true };
}

export async function listKitchenPrintDevices(tenantSlug: string): Promise<
  {
    id: string;
    name: string;
    status: string;
    last_seen_at: string | null;
    last_error: string | null;
    printer_target: unknown;
  }[]
> {
  const client = createServiceSupabase();
  if (!client) return [];

  const { data, error } = await client
    .from("kitchen_print_devices")
    .select("id, name, status, last_seen_at, last_error, printer_target")
    .eq("tenant_slug", tenantSlug.trim())
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    console.error("[listKitchenPrintDevices]", error.code ?? "", error.message);
    return [];
  }
  return (data ?? []) as {
    id: string;
    name: string;
    status: string;
    last_seen_at: string | null;
    last_error: string | null;
    printer_target: unknown;
  }[];
}
