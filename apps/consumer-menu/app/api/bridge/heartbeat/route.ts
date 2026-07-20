import { NextResponse } from "next/server";

import { resolveKitchenDeviceFromBearer } from "@/lib/kitchen-print/device-auth";
import { touchKitchenDeviceHeartbeat } from "@/lib/kitchen-print/jobs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const device = await resolveKitchenDeviceFromBearer(request.headers.get("authorization"));
  if (!device) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const o = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const printerOk = o.printer_ok === true;
  const lastError = typeof o.last_error === "string" ? o.last_error : null;
  const printerTarget =
    o.printer_target && typeof o.printer_target === "object"
      ? (o.printer_target as Record<string, unknown>)
      : null;

  await touchKitchenDeviceHeartbeat({
    deviceId: device.id,
    printerOk,
    lastError,
    printerTarget,
  });

  return NextResponse.json(
    { ok: true, tenant_slug: device.tenant_slug },
    { headers: { "Cache-Control": "no-store" } },
  );
}
