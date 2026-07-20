export type OrderLineSummary = { name: string; quantity: number };

export type OrderLineMenuAggregate = {
  menuId: string | null;
  name: string;
  quantity: number;
  /** menu_id 우선, 없으면 이름(레거시 주문). */
  aggregateKey: string;
};

function readLineName(o: Record<string, unknown>): string {
  if (typeof o.name === "string") return o.name.trim();
  if (typeof o.menu_name === "string") return o.menu_name.trim();
  return "";
}

function readLineMenuId(o: Record<string, unknown>): string | null {
  const id = typeof o.id === "string" ? o.id.trim() : "";
  return id || null;
}

function coerceItemsArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** orders.items JSON → 요약용 라인. */
export function parseOrderLineSummaries(raw: unknown): OrderLineSummary[] {
  const out: OrderLineSummary[] = [];
  for (const row of coerceItemsArray(raw)) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const name = readLineName(o);
    if (!name) continue;
    const qty = num(o.quantity) ?? num(o.qty) ?? 1;
    out.push({ name, quantity: Math.max(1, Math.floor(qty)) });
  }
  return out;
}

/** 선호메뉴 집계 — menu_id 기준(이름 변경에도 동일 메뉴로 묶음). */
export function parseOrderLinesForMenuAggregation(raw: unknown): OrderLineMenuAggregate[] {
  const out: OrderLineMenuAggregate[] = [];
  for (const row of coerceItemsArray(raw)) {
    if (!row || typeof row !== "object") continue;
    const o = row as Record<string, unknown>;
    const menuId = readLineMenuId(o);
    const name = readLineName(o);
    if (!menuId && !name) continue;
    const qty = num(o.quantity) ?? num(o.qty) ?? 1;
    out.push({
      menuId,
      name: name || menuId || "",
      quantity: Math.max(1, Math.floor(qty)),
      aggregateKey: menuId ?? `name:${name}`,
    });
  }
  return out;
}

/** 티켓 카드용 1~2줄 + `외 N개`. */
export function formatOrderLinesPreview(
  lines: OrderLineSummary[],
  maxLines = 2,
): { text: string; extraCount: number } {
  if (lines.length === 0) return { text: "", extraCount: 0 };
  const shown = lines.slice(0, maxLines);
  const text = shown.map((l) => `${l.name} ×${l.quantity}`).join(", ");
  const extraCount = Math.max(0, lines.length - maxLines);
  return { text, extraCount };
}
