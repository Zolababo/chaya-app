import { NextResponse } from "next/server";

import { consumeKitchenPairingCode } from "@/lib/kitchen-print/pairing";

export const dynamic = "force-dynamic";

/** 브리지 페어링 — 6자리 코드로 device_token 발급. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const o = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const code = typeof o.code === "string" ? o.code : "";
  const deviceName = typeof o.device_name === "string" ? o.device_name : undefined;

  const result = await consumeKitchenPairingCode({ code, deviceName });
  if (!result.ok) {
    const status = result.code === "invalid_or_expired" || result.code === "bad_code" ? 400 : 500;
    return NextResponse.json({ error: result.code }, { status });
  }

  return NextResponse.json(
    {
      ok: true,
      device_token: result.deviceToken,
      tenant_slug: result.tenantSlug,
      device_id: result.deviceId,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
