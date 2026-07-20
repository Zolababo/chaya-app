#!/usr/bin/env node
/**
 * 손님 인사이트 임계값 시뮬레이션 — 실제 orders(completed) 기준.
 * 앱과 동일 규칙: lib/merchant/guest-preferred-menu.ts
 *
 * Usage (repo root, .env 또는 환경변수):
 *   node apps/consumer-menu/scripts/simulate-guest-insight-thresholds.mjs [tenant_slug]
 *
 * Needs: NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY
 */
import { createClient } from "@supabase/supabase-js";

const MIN_LIFETIME_VISITS = 3;
const MIN_SHARE = 0.5;
const REGULAR_WINDOW_DAYS = 90;
const REGULAR_MIN_VISITS = 3;

const tenant = (process.argv[2] || "demo").trim();
const url =
  process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
  process.env.SUPABASE_URL?.trim() ||
  "";
const key =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
  process.env.SUPABASE_SECRET_KEY?.trim() ||
  "";

if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

function parseLines(items) {
  const raw = Array.isArray(items) ? items : [];
  const out = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const id = typeof row.id === "string" ? row.id.trim() : "";
    const name =
      typeof row.name === "string"
        ? row.name.trim()
        : typeof row.menu_name === "string"
          ? row.menu_name.trim()
          : "";
    if (!id && !name) continue;
    const q = Number(row.quantity ?? row.qty ?? 1);
    const quantity = Number.isFinite(q) ? Math.max(1, Math.floor(q)) : 1;
    out.push({
      menuId: id || null,
      name: name || id,
      quantity,
      aggregateKey: id || `name:${name}`,
    });
  }
  return out;
}

function resolvePreferred(priorOrders, activeMenuIds) {
  const buckets = new Map();
  for (const order of priorOrders) {
    for (const line of parseLines(order.items)) {
      const b = buckets.get(line.aggregateKey);
      if (b) {
        b.quantity += line.quantity;
        if (line.name) b.displayName = line.name;
      } else {
        buckets.set(line.aggregateKey, {
          menuId: line.menuId,
          displayName: line.name,
          quantity: line.quantity,
        });
      }
    }
  }
  if (buckets.size === 0) return null;
  let total = 0;
  for (const b of buckets.values()) total += b.quantity;
  if (total <= 0) return null;
  const ranked = [...buckets.values()].sort((a, b) => {
    if (b.quantity !== a.quantity) return b.quantity - a.quantity;
    return a.displayName.localeCompare(b.displayName, "ko");
  });
  const top = ranked[0];
  if (!top) return null;
  if (ranked.length >= 2 && ranked[1].quantity === top.quantity) return null;
  const share = top.quantity / total;
  if (share < MIN_SHARE) return null;
  if (top.menuId && activeMenuIds.size > 0 && !activeMenuIds.has(top.menuId)) return null;
  return { menuName: top.displayName, share };
}

function countInWindow(completedAts, days, nowMs = Date.now()) {
  const since = nowMs - days * 24 * 60 * 60 * 1000;
  let n = 0;
  for (const at of completedAts) {
    const ms = Date.parse(at);
    if (Number.isFinite(ms) && ms >= since) n += 1;
  }
  return n;
}

const client = createClient(url, key, { auth: { persistSession: false } });

const { data: menuRows } = await client.from("ChayaMenus").select("id").eq("tenant_slug", tenant);
const activeMenuIds = new Set(
  (menuRows ?? [])
    .map((r) => (typeof r.id === "string" ? r.id.trim() : ""))
    .filter(Boolean),
);

const { data: orders, error } = await client
  .from("orders")
  .select("id, guest_session_id, completed_at, created_at, items")
  .eq("tenant_slug", tenant)
  .eq("status", "completed")
  .not("guest_session_id", "is", null)
  .order("completed_at", { ascending: true });

if (error) {
  console.error(error.message);
  process.exit(1);
}

const bySession = new Map();
for (const row of orders ?? []) {
  const sid = typeof row.guest_session_id === "string" ? row.guest_session_id.trim() : "";
  if (!sid) continue;
  const at =
    typeof row.completed_at === "string"
      ? row.completed_at
      : typeof row.created_at === "string"
        ? row.created_at
        : "";
  const list = bySession.get(sid) ?? [];
  list.push({ id: row.id, completed_at: at, items: row.items });
  bySession.set(sid, list);
}

let guests = 0;
let visits3plus = 0;
let activeRegular = 0;

for (const [, history] of bySession) {
  guests += 1;
  const visitNumber = history.length;
  const ats = history.map((h) => h.completed_at).filter(Boolean);

  if (visitNumber >= MIN_LIFETIME_VISITS) visits3plus += 1;
  if (countInWindow(ats, REGULAR_WINDOW_DAYS) >= REGULAR_MIN_VISITS) activeRegular += 1;
}

/** 다음 주문 접수 시점(현재 이력 전체를 prior로) 선호메뉴 노출 여부 */
let preferredOnNext = 0;
for (const [, history] of bySession) {
  const visitNumber = history.length + 1;
  if (visitNumber >= MIN_LIFETIME_VISITS && resolvePreferred(history, activeMenuIds)) {
    preferredOnNext += 1;
  }
}

const pct = (n) => (guests > 0 ? ((100 * n) / guests).toFixed(1) : "0.0");

console.log(`\nCHAYA guest insight simulation — tenant: ${tenant}`);
console.log(`Completed-order guests (sessions): ${guests}`);
console.log(`Completed orders total: ${orders?.length ?? 0}`);
console.log("");
console.log(`Lifetime visits >= ${MIN_LIFETIME_VISITS}: ${visits3plus} (${pct(visits3plus)}%)`);
console.log(
  `Active 단골 (90d >= ${REGULAR_MIN_VISITS} visits): ${activeRegular} (${pct(activeRegular)}%)`,
);
console.log(
  `Would show 선호메뉴 on next order (${MIN_LIFETIME_VISITS}+ visits, ${MIN_SHARE * 100}%+ share, no tie, active menu): ${preferredOnNext} (${pct(preferredOnNext)}%)`,
);
console.log("");
console.log("Target band (rule of thumb): each rate roughly 10–30% is readable; >70% = diluted, <5% = invisible.");
console.log("Tune: GUEST_PREFERRED_MENU_MIN_* / GUEST_ACTIVE_REGULAR_* in guest-visit-policy.ts\n");
