import "server-only";

import { buildKitchenPrintPayload } from "@/lib/kitchen-print/payload";
import type { KitchenPrintJobKind, KitchenPrintPayload } from "@/lib/kitchen-print/types";
import { createServiceSupabase } from "@/lib/supabase/create-service-client";
import { fetchTenantStoreSettings } from "@/lib/tenant/tenant-store-settings";

export async function isKitchenPrintEnabled(tenantSlug: string): Promise<boolean> {
  const settings = await fetchTenantStoreSettings(tenantSlug);
  return settings.kitchenPrintEnabled === true;
}

export async function enqueueKitchenPrintJob(input: {
  tenantSlug: string;
  orderId: string;
  kind: KitchenPrintJobKind;
  payload: KitchenPrintPayload;
  /** false면 enabled 플래그 무시(재출력은 점주가 명시적으로 요청) */
  requireEnabled?: boolean;
}): Promise<{ ok: true; jobId: string } | { ok: false; code: string }> {
  const tenant = input.tenantSlug.trim();
  if (!tenant || !input.orderId) return { ok: false, code: "bad_input" };

  if (input.requireEnabled !== false) {
    const enabled = await isKitchenPrintEnabled(tenant);
    if (!enabled) return { ok: false, code: "disabled" };
  }

  const client = createServiceSupabase();
  if (!client) return { ok: false, code: "no_service" };

  const { data, error } = await client
    .from("kitchen_print_jobs")
    .insert({
      tenant_slug: tenant,
      order_id: input.orderId,
      kind: input.kind,
      status: "queued",
      payload: input.payload,
    })
    .select("id")
    .single();

  if (error) {
    console.error("[enqueueKitchenPrintJob]", error.code ?? "", error.message);
    return { ok: false, code: "db" };
  }
  const id = data && typeof data === "object" ? (data as { id?: unknown }).id : null;
  if (typeof id !== "string") return { ok: false, code: "no_id" };
  return { ok: true, jobId: id };
}

/** 손님 주문 직후 — 실패해도 주문 응답에 영향 없음. */
export async function enqueueKitchenPrintForNewOrder(input: {
  tenantSlug: string;
  orderId: string;
  orderNo: number | null;
  tableNo: string | null;
  guestNote: string | null;
  items: unknown;
  totalPrice: number;
}): Promise<void> {
  try {
    const settings = await fetchTenantStoreSettings(input.tenantSlug);
    if (!settings.kitchenPrintEnabled) return;

    const payload = buildKitchenPrintPayload({
      storeName: settings.displayName,
      orderNo: input.orderNo,
      tableNo: input.tableNo,
      guestNote: input.guestNote,
      items: input.items,
      totalPrice: input.totalPrice,
    });

    await enqueueKitchenPrintJob({
      tenantSlug: input.tenantSlug,
      orderId: input.orderId,
      kind: "order_created",
      payload,
      requireEnabled: false,
    });
  } catch (e) {
    console.error("[enqueueKitchenPrintForNewOrder]", e);
  }
}

export async function enqueueKitchenPrintReprint(input: {
  tenantSlug: string;
  orderId: string;
}): Promise<{ ok: true; jobId: string } | { ok: false; code: string }> {
  const client = createServiceSupabase();
  if (!client) return { ok: false, code: "no_service" };

  const { data: order, error } = await client
    .from("orders")
    .select("id, tenant_slug, order_no, table_no, guest_note, items, total_price, created_at")
    .eq("id", input.orderId)
    .eq("tenant_slug", input.tenantSlug.trim())
    .maybeSingle();

  if (error) {
    console.error("[enqueueKitchenPrintReprint]", error.code ?? "", error.message);
    return { ok: false, code: "db" };
  }
  if (!order) return { ok: false, code: "not_found" };

  const row = order as Record<string, unknown>;
  const settings = await fetchTenantStoreSettings(input.tenantSlug);
  const orderNo =
    typeof row.order_no === "number"
      ? row.order_no
      : typeof row.order_no === "string"
        ? Number(row.order_no)
        : null;

  const payload = buildKitchenPrintPayload({
    storeName: settings.displayName,
    orderNo: Number.isFinite(orderNo as number) ? (orderNo as number) : null,
    tableNo: typeof row.table_no === "string" ? row.table_no : null,
    createdAtIso: typeof row.created_at === "string" ? row.created_at : undefined,
    guestNote: typeof row.guest_note === "string" ? row.guest_note : null,
    items: row.items,
    totalPrice: typeof row.total_price === "number" ? row.total_price : Number(row.total_price) || 0,
  });

  return enqueueKitchenPrintJob({
    tenantSlug: input.tenantSlug,
    orderId: input.orderId,
    kind: "reprint",
    payload,
    requireEnabled: false,
  });
}
