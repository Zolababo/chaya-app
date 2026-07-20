"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getMerchantTenantActionAccess } from "@/lib/merchant/merchant-access";
import { canManageKitchenPrint } from "@/lib/merchant/merchant-role-capabilities";
import { recordMerchantAuditEvent } from "@/lib/merchant/record-merchant-audit";
import {
  createKitchenPairingCode,
  revokeKitchenPrintDevice,
} from "@/lib/kitchen-print/pairing";
import { patchTenantStoreSettings } from "@/lib/tenant/patch-tenant-store-settings";

function kitchenPrinterUrl(tenant: string, query?: Record<string, string>): never {
  const t = encodeURIComponent(tenant);
  const base = `/m/${t}/more/kitchen-printer`;
  if (!query || Object.keys(query).length === 0) redirect(base);
  redirect(`${base}?${new URLSearchParams(query).toString()}`);
}

export async function setKitchenPrintEnabledFromForm(formData: FormData): Promise<void> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageKitchenPrint(access.role)) {
    kitchenPrinterUrl(String(formData.get("tenant_slug") ?? "").trim() || "demo", {
      e: "forbidden",
    });
  }

  const enabled = String(formData.get("enabled") ?? "") === "1";
  const result = await patchTenantStoreSettings(access.tenant, {
    kitchen_print_enabled: enabled,
  });
  if (!result.ok) {
    kitchenPrinterUrl(access.tenant, { e: result.code });
  }

  void recordMerchantAuditEvent({
    tenantSlug: access.tenant,
    actorUserId: access.userId,
    action: "kitchen_print_enabled",
    detail: { enabled },
  });

  revalidatePath(`/m/${access.tenant}/more/kitchen-printer`);
  kitchenPrinterUrl(access.tenant, { ok: enabled ? "enabled" : "disabled" });
}

export async function createKitchenPairingCodeFromForm(formData: FormData): Promise<void> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageKitchenPrint(access.role)) {
    kitchenPrinterUrl(String(formData.get("tenant_slug") ?? "").trim() || "demo", {
      e: "forbidden",
    });
  }

  const result = await createKitchenPairingCode(access.tenant);
  if (!result.ok) {
    kitchenPrinterUrl(access.tenant, { e: result.code });
  }

  void recordMerchantAuditEvent({
    tenantSlug: access.tenant,
    actorUserId: access.userId,
    action: "kitchen_print_pairing",
    detail: {},
  });

  revalidatePath(`/m/${access.tenant}/more/kitchen-printer`);
  kitchenPrinterUrl(access.tenant, {
    ok: "pairing",
    code: result.code,
    exp: result.expiresAt,
  });
}

export async function revokeKitchenPrintDeviceFromForm(formData: FormData): Promise<void> {
  const access = await getMerchantTenantActionAccess(formData);
  if (!access || !canManageKitchenPrint(access.role)) {
    kitchenPrinterUrl(String(formData.get("tenant_slug") ?? "").trim() || "demo", {
      e: "forbidden",
    });
  }

  const deviceId = String(formData.get("device_id") ?? "").trim();
  if (!deviceId) {
    kitchenPrinterUrl(access.tenant, { e: "bad_input" });
  }

  const result = await revokeKitchenPrintDevice(access.tenant, deviceId);
  if (!result.ok) {
    kitchenPrinterUrl(access.tenant, { e: result.code });
  }

  void recordMerchantAuditEvent({
    tenantSlug: access.tenant,
    actorUserId: access.userId,
    action: "kitchen_print_revoke",
    detail: { device_id: deviceId },
  });

  revalidatePath(`/m/${access.tenant}/more/kitchen-printer`);
  kitchenPrinterUrl(access.tenant, { ok: "revoked" });
}
