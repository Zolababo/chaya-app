"use server";

import { requirePlatformOperator } from "@/lib/platform/require-platform-operator";
import {
  quickOpenStoreForOps,
  type QuickOpenResult,
} from "@/lib/platform/ops-quick-open-store";

export async function quickOpenStoreAction(
  _prev: QuickOpenResult,
  formData: FormData,
): Promise<QuickOpenResult> {
  const { userId } = await requirePlatformOperator("/ops/quick-open");

  const storeName = String(formData.get("store_name") ?? "");
  const slugHint = String(formData.get("slug_hint") ?? "");
  const email = String(formData.get("email") ?? "");
  const phone = String(formData.get("phone") ?? "");

  return quickOpenStoreForOps({
    storeName,
    slugHint,
    email,
    phone,
    actorUserId: userId,
  });
}
