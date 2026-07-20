import type { KitchenPrintLine, KitchenPrintPayload } from "@/lib/kitchen-print/types";

type OrderLineLike = {
  name?: unknown;
  quantity?: unknown;
  notes?: unknown;
};

function asLines(items: unknown): KitchenPrintLine[] {
  if (!Array.isArray(items)) return [];
  const out: KitchenPrintLine[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as OrderLineLike;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!name) continue;
    const qtyRaw = typeof row.quantity === "number" ? row.quantity : Number(row.quantity);
    const qty = Number.isFinite(qtyRaw) && qtyRaw >= 1 ? Math.floor(qtyRaw) : 1;
    const notes = typeof row.notes === "string" ? row.notes.trim() : "";
    out.push({
      name: name.slice(0, 80),
      qty,
      options: notes ? [notes.slice(0, 120)] : [],
    });
  }
  return out;
}

export function buildKitchenPrintPayload(input: {
  storeName: string | null | undefined;
  orderNo: number | null;
  tableNo: string | null | undefined;
  createdAtIso?: string;
  guestNote: string | null | undefined;
  items: unknown;
  totalPrice: number;
}): KitchenPrintPayload {
  return {
    store_name: (input.storeName?.trim() || "CHAYA").slice(0, 80),
    order_no: input.orderNo,
    table_no: input.tableNo?.trim() || null,
    created_at: input.createdAtIso ?? new Date().toISOString(),
    guest_note: input.guestNote?.trim()?.slice(0, 500) || null,
    lines: asLines(input.items),
    total_price: Number.isFinite(input.totalPrice) ? input.totalPrice : 0,
  };
}
