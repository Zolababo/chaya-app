import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function hashKitchenPrintSecret(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export function generateKitchenDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

/** 점주가 입력하는 짧은 페어링 코드 (숫자 6자리). */
export function generateKitchenPairingCode(): string {
  const n = randomBytes(3).readUIntBE(0, 3) % 1_000_000;
  return String(n).padStart(6, "0");
}

export function safeEqualHex(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, "utf8");
    const bb = Buffer.from(b, "utf8");
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}
