"use client";

import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { useEffect, useState, useTransition } from "react";

import { setOrderFlowSimpleFromForm } from "@/app/m/[tenant]/orders/actions";

type Props = {
  tenant: string;
  enabled: boolean;
  canEdit: boolean;
};

function PendingHint() {
  const { pending } = useFormStatus();
  return (
    <span className="sr-only" aria-live="polite">
      {pending ? "심플 모드 저장 중" : ""}
    </span>
  );
}

/**
 * 주문 툴바 — 심플 모드(매장 공유). DB status는 유지하고 주 버튼만 「다음 단계」로.
 */
export function MerchantOrderFlowSimpleToggle({ tenant, enabled, canEdit }: Props) {
  const router = useRouter();
  const [local, setLocal] = useState(enabled);
  const [, startTransition] = useTransition();

  useEffect(() => {
    setLocal(enabled);
  }, [enabled]);

  if (!canEdit) {
    return local ? (
      <span className="shrink-0 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
        심플 모드
      </span>
    ) : null;
  }

  return (
    <form
      action={async (fd) => {
        const next = String(fd.get("enabled") ?? "") === "1";
        setLocal(next);
        await setOrderFlowSimpleFromForm(fd);
        startTransition(() => router.refresh());
      }}
      className="shrink-0"
    >
      <input type="hidden" name="tenant_slug" value={tenant} />
      <input type="hidden" name="enabled" value={local ? "0" : "1"} />
      <button
        type="submit"
        className={[
          "rounded-full px-2.5 py-1 text-[11px] font-bold transition",
          local
            ? "bg-chaya-primary text-chaya-on-primary"
            : "border border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200",
        ].join(" ")}
        aria-pressed={local}
        title="켜면 주문 버튼이 「다음 단계」로 단순해지고 매장 기기 모두에 적용됩니다"
      >
        심플 모드{local ? " ON" : ""}
        <PendingHint />
      </button>
    </form>
  );
}
