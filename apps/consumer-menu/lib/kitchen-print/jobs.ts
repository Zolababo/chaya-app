import "server-only";

import type { KitchenPrintPayload } from "@/lib/kitchen-print/types";
import { createServiceSupabase } from "@/lib/supabase/create-service-client";

const LEASE_MS = 60_000;

export type ClaimedKitchenJob = {
  id: string;
  kind: string;
  payload: KitchenPrintPayload;
};

function parsePayload(raw: unknown): KitchenPrintPayload {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const linesRaw = Array.isArray(o.lines) ? o.lines : [];
  return {
    store_name: typeof o.store_name === "string" ? o.store_name : "CHAYA",
    order_no: typeof o.order_no === "number" ? o.order_no : null,
    table_no: typeof o.table_no === "string" ? o.table_no : null,
    created_at: typeof o.created_at === "string" ? o.created_at : new Date().toISOString(),
    guest_note: typeof o.guest_note === "string" ? o.guest_note : null,
    lines: linesRaw
      .map((line) => {
        if (!line || typeof line !== "object") return null;
        const l = line as Record<string, unknown>;
        const name = typeof l.name === "string" ? l.name : "";
        if (!name) return null;
        const qty = typeof l.qty === "number" ? l.qty : Number(l.qty) || 1;
        const options = Array.isArray(l.options)
          ? l.options.filter((x): x is string => typeof x === "string")
          : [];
        return { name, qty, options };
      })
      .filter((x): x is { name: string; qty: number; options: string[] } => x != null),
    total_price: typeof o.total_price === "number" ? o.total_price : Number(o.total_price) || 0,
  };
}

/** 만료된 printing 잡을 다시 queued 로. */
async function reclaimStalePrinting(tenantSlug: string): Promise<void> {
  const client = createServiceSupabase();
  if (!client) return;
  const cutoff = new Date(Date.now() - LEASE_MS).toISOString();
  await client
    .from("kitchen_print_jobs")
    .update({
      status: "queued",
      claimed_at: null,
      claimed_by_device_id: null,
    })
    .eq("tenant_slug", tenantSlug)
    .eq("status", "printing")
    .lt("claimed_at", cutoff);
}

export async function claimKitchenPrintJobs(input: {
  tenantSlug: string;
  deviceId: string;
  limit?: number;
}): Promise<ClaimedKitchenJob[]> {
  const client = createServiceSupabase();
  if (!client) return [];

  await reclaimStalePrinting(input.tenantSlug);

  const limit = Math.min(Math.max(input.limit ?? 5, 1), 10);
  const { data: queued, error } = await client
    .from("kitchen_print_jobs")
    .select("id, kind, payload, attempt_count, max_attempts")
    .eq("tenant_slug", input.tenantSlug)
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("[claimKitchenPrintJobs]", error.code ?? "", error.message);
    return [];
  }

  const out: ClaimedKitchenJob[] = [];
  const now = new Date().toISOString();

  for (const row of queued ?? []) {
    const rec = row as Record<string, unknown>;
    if (typeof rec.id !== "string") continue;
    const attempts = typeof rec.attempt_count === "number" ? rec.attempt_count : 0;
    const max = typeof rec.max_attempts === "number" ? rec.max_attempts : 5;
    if (attempts >= max) {
      await client
        .from("kitchen_print_jobs")
        .update({
          status: "failed",
          finished_at: now,
          error_code: "max_attempts",
          error_detail: "재시도 한도 초과",
        })
        .eq("id", rec.id)
        .eq("status", "queued");
      continue;
    }

    const { data: claimed } = await client
      .from("kitchen_print_jobs")
      .update({
        status: "printing",
        claimed_at: now,
        claimed_by_device_id: input.deviceId,
        attempt_count: attempts + 1,
        device_id: input.deviceId,
      })
      .eq("id", rec.id)
      .eq("status", "queued")
      .select("id, kind, payload")
      .maybeSingle();

    if (!claimed) continue;
    const c = claimed as Record<string, unknown>;
    out.push({
      id: String(c.id),
      kind: typeof c.kind === "string" ? c.kind : "order_created",
      payload: parsePayload(c.payload),
    });
  }

  return out;
}

export async function ackKitchenPrintJob(input: {
  tenantSlug: string;
  deviceId: string;
  jobId: string;
  ok: boolean;
  errorCode?: string;
  errorDetail?: string;
}): Promise<{ ok: true } | { ok: false; code: string }> {
  const client = createServiceSupabase();
  if (!client) return { ok: false, code: "no_service" };

  const now = new Date().toISOString();

  if (input.ok) {
    const { error } = await client
      .from("kitchen_print_jobs")
      .update({
        status: "done",
        finished_at: now,
        error_code: null,
        error_detail: null,
      })
      .eq("id", input.jobId)
      .eq("tenant_slug", input.tenantSlug)
      .eq("status", "printing");

    if (error) {
      console.error("[ackKitchenPrintJob] ok", error.code ?? "", error.message);
      return { ok: false, code: "db" };
    }
    return { ok: true };
  }

  const { data: job } = await client
    .from("kitchen_print_jobs")
    .select("attempt_count, max_attempts")
    .eq("id", input.jobId)
    .eq("tenant_slug", input.tenantSlug)
    .maybeSingle();

  const attempts =
    job && typeof (job as { attempt_count?: unknown }).attempt_count === "number"
      ? (job as { attempt_count: number }).attempt_count
      : 1;
  const max =
    job && typeof (job as { max_attempts?: unknown }).max_attempts === "number"
      ? (job as { max_attempts: number }).max_attempts
      : 5;

  const terminal = attempts >= max;
  const { error } = await client
    .from("kitchen_print_jobs")
    .update({
      status: terminal ? "failed" : "queued",
      finished_at: terminal ? now : null,
      claimed_at: null,
      claimed_by_device_id: null,
      error_code: (input.errorCode ?? "print_failed").slice(0, 64),
      error_detail: (input.errorDetail ?? "").slice(0, 500) || null,
    })
    .eq("id", input.jobId)
    .eq("tenant_slug", input.tenantSlug)
    .eq("status", "printing");

  if (error) {
    console.error("[ackKitchenPrintJob] fail", error.code ?? "", error.message);
    return { ok: false, code: "db" };
  }

  await client
    .from("kitchen_print_devices")
    .update({
      last_error: (input.errorDetail || input.errorCode || "print_failed").slice(0, 500),
    })
    .eq("id", input.deviceId);

  return { ok: true };
}

export async function touchKitchenDeviceHeartbeat(input: {
  deviceId: string;
  printerOk?: boolean;
  lastError?: string | null;
  printerTarget?: Record<string, unknown> | null;
}): Promise<void> {
  const client = createServiceSupabase();
  if (!client) return;

  const patch: Record<string, unknown> = {
    last_seen_at: new Date().toISOString(),
  };
  if (input.lastError !== undefined) {
    patch.last_error = input.lastError?.slice(0, 500) ?? null;
  } else if (input.printerOk === true) {
    patch.last_error = null;
  }
  if (input.printerTarget) {
    patch.printer_target = input.printerTarget;
  }

  await client.from("kitchen_print_devices").update(patch).eq("id", input.deviceId);
}
