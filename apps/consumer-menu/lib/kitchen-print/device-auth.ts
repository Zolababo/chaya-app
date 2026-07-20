import "server-only";

import { hashKitchenPrintSecret, safeEqualHex } from "@/lib/kitchen-print/crypto";
import { createServiceSupabase } from "@/lib/supabase/create-service-client";

export type KitchenPrintDeviceRow = {
  id: string;
  tenant_slug: string;
  name: string;
  status: string;
};

export async function resolveKitchenDeviceFromBearer(
  authorization: string | null,
): Promise<KitchenPrintDeviceRow | null> {
  if (!authorization?.startsWith("Bearer ")) return null;
  const token = authorization.slice("Bearer ".length).trim();
  if (!token || token.length < 16) return null;

  const tokenHash = hashKitchenPrintSecret(token);
  const client = createServiceSupabase();
  if (!client) return null;

  const { data, error } = await client
    .from("kitchen_print_devices")
    .select("id, tenant_slug, name, status, device_token_hash")
    .eq("device_token_hash", tokenHash)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    console.error("[resolveKitchenDevice]", error.code ?? "", error.message);
    return null;
  }
  if (!data) return null;

  const rec = data as Record<string, unknown>;
  const stored = typeof rec.device_token_hash === "string" ? rec.device_token_hash : "";
  if (!stored || !safeEqualHex(stored, tokenHash)) return null;
  if (typeof rec.id !== "string" || typeof rec.tenant_slug !== "string") return null;

  return {
    id: rec.id,
    tenant_slug: rec.tenant_slug,
    name: typeof rec.name === "string" ? rec.name : "주방 프린터",
    status: typeof rec.status === "string" ? rec.status : "active",
  };
}
