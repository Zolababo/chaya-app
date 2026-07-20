import { NextResponse } from "next/server";

import { resolveKitchenDeviceFromBearer } from "@/lib/kitchen-print/device-auth";
import { claimKitchenPrintJobs } from "@/lib/kitchen-print/jobs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const device = await resolveKitchenDeviceFromBearer(request.headers.get("authorization"));
  if (!device) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let limit = 5;
  try {
    const body = await request.json();
    if (body && typeof body === "object" && typeof (body as { limit?: unknown }).limit === "number") {
      limit = (body as { limit: number }).limit;
    }
  } catch {
    /* empty body ok */
  }

  const jobs = await claimKitchenPrintJobs({
    tenantSlug: device.tenant_slug,
    deviceId: device.id,
    limit,
  });

  return NextResponse.json(
    { ok: true, jobs },
    { headers: { "Cache-Control": "no-store" } },
  );
}
