"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useConsumerLocale } from "@/lib/i18n/consumer-locale-context";
import { resolveGuestOrderError } from "@/lib/i18n/consumer-messages-errors";
import type { GuestOrderErrorCode } from "@/lib/i18n/guest-order-error-codes";

const ENTRY_ERROR_MAP: Record<string, GuestOrderErrorCode> = {
  table_qr: "table_qr_invalid",
  invalid_table: "invalid_table",
};

const ALERT_CLASS =
  "border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-950 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100";

/** `/qr` 입장 실패 리다이렉트 `?e=table_qr|invalid_table` 안내. */
export function TableQrEntryErrorBanner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { locale } = useConsumerLocale();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const raw = searchParams.get("e")?.trim() ?? "";
    const code = ENTRY_ERROR_MAP[raw];
    if (!code) return;

    setMessage(resolveGuestOrderError(code, locale));

    const next = new URLSearchParams(searchParams.toString());
    if (!next.has("e")) return;
    next.delete("e");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [locale, pathname, router, searchParams]);

  if (!message) return null;

  return (
    <div role="alert" className={ALERT_CLASS}>
      {message}
    </div>
  );
}
