"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { useMerchantLiveStatus } from "@/lib/merchant/merchant-live-status-context";
import {
  isMerchantWakeLockHeld,
  isMerchantWakeLockSupported,
} from "@/lib/merchant/merchant-wake-lock";

type Props = {
  tenant: string;
};

type NotifyPerm = NotificationPermission | "unsupported";

/**
 * 고정 카운터 화면 — 연결·Wake Lock·알림 권한이 조용히 깨진 경우를 상단에 노출.
 */
export function MerchantOpsHealthStrip({ tenant }: Props) {
  const tEnc = encodeURIComponent(tenant);
  const { linkState } = useMerchantLiveStatus();
  const [wakeOk, setWakeOk] = useState<boolean | null>(null);
  const [notifyPerm, setNotifyPerm] = useState<NotifyPerm>("default");

  useEffect(() => {
    const readNotify = () => {
      if (typeof Notification === "undefined") {
        setNotifyPerm("unsupported");
        return;
      }
      setNotifyPerm(Notification.permission);
    };
    readNotify();

    const readWake = () => {
      if (!isMerchantWakeLockSupported()) {
        setWakeOk(null);
        return;
      }
      setWakeOk(isMerchantWakeLockHeld());
    };
    readWake();
    const id = window.setInterval(readWake, 8_000);

    const onVis = () => {
      readNotify();
      readWake();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const issues: { id: string; text: string; href?: string; hrefLabel?: string }[] = [];

  if (linkState === "error" || linkState === "stale") {
    issues.push({
      id: "link",
      text:
        linkState === "error"
          ? "주문 연결이 끊겼습니다. 화면을 유지한 채 네트워크를 확인하세요."
          : "주문 갱신이 늦습니다. 탭이 앞에 있는지·네트워크를 확인하세요.",
    });
  }

  if (notifyPerm === "denied") {
    issues.push({
      id: "notify",
      text: "브라우저 알림 권한이 거부되어 있습니다. 사이트 설정에서 알림을 허용하세요.",
      href: `/m/${tEnc}/more/notifications`,
      hrefLabel: "알림 설정",
    });
  }

  if (wakeOk === false && isMerchantWakeLockSupported()) {
    issues.push({
      id: "wake",
      text: "화면 켜짐 유지가 꺼져 있을 수 있습니다. 이 탭을 앞에 두고 충전하세요.",
    });
  }

  if (issues.length === 0) return null;

  return (
    <div
      className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100"
      role="status"
    >
      <ul className="mx-auto flex max-w-[var(--chaya-shell-max,40rem)] flex-col gap-1.5">
        {issues.map((issue) => (
          <li key={issue.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="font-semibold">{issue.text}</span>
            {issue.href && issue.hrefLabel ? (
              <Link
                href={issue.href}
                className="font-bold text-amber-900 underline underline-offset-2 dark:text-amber-50"
              >
                {issue.hrefLabel}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
