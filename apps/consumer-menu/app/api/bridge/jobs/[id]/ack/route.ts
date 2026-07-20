import { NextResponse } from "next/server";

import { resolveKitchenDeviceFromBearer } from "@/lib/kitchen-print/device-auth";
import { ackKitchenPrintJob } from "@/lib/kitchen-print/jobs";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Props) {
  const device = await resolveKitchenDeviceFromBearer(request.headers.get("authorization"));
  if (!device) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id: jobId } = await params;
  if (!jobId?.trim()) {
    return NextResponse.json({ error: "bad_id" }, { status: 400 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const o = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const ok = o.ok === true;
  const errorCode = typeof o.error_code === "string" ? o.error_code : undefined;
  const errorDetail = typeof o.error_detail === "string" ? o.error_detail : undefined;

  const result = await ackKitchenPrintJob({
    tenantSlug: device.tenant_slug,
    deviceId: device.id,
    jobId: jobId.trim(),
    ok,
    errorCode,
    errorDetail,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.code }, { status: 500 });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
