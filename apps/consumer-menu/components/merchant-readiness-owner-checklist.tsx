"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { chayaSurfaceCardPaddedClass } from "@/components/menu-list-styles";
import { useMerchantPendingCount } from "@/lib/merchant/merchant-pending-count-context";

type CheckItem = {
  id: string;
  title: string;
  detail: string;
  status: "ok" | "warn" | "info";
  href?: string;
  hrefLabel?: string;
};

type Props = {
  tenant: string;
  menuCount: number;
  activeTableCount: number;
  canManageMenus: boolean;
  canManageTables: boolean;
};

function statusBadge(status: CheckItem["status"]): { label: string; className: string } {
  switch (status) {
    case "ok":
      return {
        label: "완료",
        className:
          "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200",
      };
    case "warn":
      return {
        label: "확인 필요",
        className: "bg-amber-100 text-amber-950 dark:bg-amber-950/50 dark:text-amber-100",
      };
    default:
      return {
        label: "안내",
        className: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
      };
  }
}

export function MerchantReadinessOwnerChecklist({
  tenant,
  menuCount,
  activeTableCount,
  canManageMenus,
  canManageTables,
}: Props) {
  const t = encodeURIComponent(tenant);
  const { pendingCount: pendingOrderCount } = useMerchantPendingCount();
  const [notifyPerm, setNotifyPerm] = useState<NotificationPermission | "unsupported" | null>(
    null,
  );

  useEffect(() => {
    if (typeof Notification === "undefined") {
      setNotifyPerm("unsupported");
      return;
    }
    setNotifyPerm(Notification.permission);
  }, []);

  const notifyStatus: CheckItem["status"] =
    notifyPerm === "granted" ? "ok" : notifyPerm === "denied" ? "warn" : "info";

  const items: CheckItem[] = [
    {
      id: "device",
      title: "고정 화면 기기",
      detail:
        "카운터에 두는 고정 화면 1대(대출·중고 OK). 가능하면 Android + 홈 화면 추가(PWA). iOS Safari 탭은 백그라운드에서 폴링이 멈출 수 있습니다.",
      status: "info",
    },
    {
      id: "menus",
      title: "메뉴 등록",
      detail:
        menuCount > 0
          ? `등록된 메뉴 ${menuCount}개 — 손님 메뉴판에 표시됩니다.`
          : "메뉴가 없으면 손님이 주문할 수 없습니다.",
      status: menuCount > 0 ? "ok" : "warn",
      href: canManageMenus ? `/m/${t}/menus` : `/t/${t}`,
      hrefLabel: menuCount > 0 ? "메뉴 확인" : canManageMenus ? "메뉴 추가" : "손님 메뉴 보기",
    },
    {
      id: "tables",
      title: "테이블 QR",
      detail:
        activeTableCount > 0
          ? `활성 테이블 ${activeTableCount}개 — QR을 인쇄해 테이블에 붙이세요.`
          : "테이블 번호·QR을 등록하면 손님이 스캔해 주문합니다.",
      status: activeTableCount > 0 ? "ok" : "warn",
      href: canManageTables ? `/m/${t}/tables` : undefined,
      hrefLabel: canManageTables ? (activeTableCount > 0 ? "테이블·QR" : "테이블 추가") : undefined,
    },
    {
      id: "preview",
      title: "손님 화면 확인",
      detail: "메뉴·가격·품절이 매장에서 보이는 것과 같은지 새 탭에서 확인하세요.",
      status: "info",
      href: `/t/${t}`,
      hrefLabel: "손님 메뉴판 열기",
    },
    {
      id: "orders",
      title: "주문 받기 연습",
      detail:
        pendingOrderCount != null && pendingOrderCount > 0
          ? `지금 대기 주문 ${pendingOrderCount}건 — 주문 큐에서 상태를 바꿔 보세요.`
          : "QR로 테스트 주문을 넣은 뒤, 주문 큐에 들어오는지 확인하세요.",
      status: pendingOrderCount != null && pendingOrderCount > 0 ? "info" : "info",
      href: `/m/${t}/orders`,
      hrefLabel: "주문 큐",
    },
    {
      id: "notify-permission",
      title: "브라우저 알림 권한",
      detail:
        notifyPerm === "granted"
          ? "알림 권한이 허용되어 있습니다. OS 설정에서도 꺼지지 않았는지 확인하세요."
          : notifyPerm === "denied"
            ? "권한이 거부되어 소리·푸시가 막힐 수 있습니다. 사이트 설정에서 알림을 허용하세요."
            : "알림 설정에서 권한 프롬프트를 허용했는지 확인하세요.",
      status: notifyStatus,
      href: `/m/${t}/more/notifications`,
      hrefLabel: "알림 설정",
    },
    {
      id: "alerts",
      title: "새 주문 알림",
      detail:
        "주방 알람·재알림·브라우저 푸시를 켜 두세요. 화면에 안 뜨면 손님이 카운터에서 불러 달라고 안내하는 것도 백업입니다.",
      status: "info",
      href: `/m/${t}/more/notifications`,
      hrefLabel: "알림 설정",
    },
    {
      id: "printer",
      title: "주방 프린터(쓰는 매장)",
      detail:
        "코드에 브리지가 있어도 실환경 검증과 다릅니다. 페어링 후 테스트 주문으로 실제 영수증이 나오는지 확인하세요.",
      status: "info",
      href: `/m/${t}/more/kitchen-printer`,
      hrefLabel: "프린터 설정",
    },
    {
      id: "simple",
      title: "심플 모드(권장)",
      detail: "주문 큐 툴바에서 심플 모드를 켜면 주 버튼이 「다음 단계」로 단순해집니다. 매장 전 기기에 공유됩니다.",
      status: "info",
      href: `/m/${t}/orders`,
      hrefLabel: "주문 큐",
    },
  ];

  return (
    <section className={chayaSurfaceCardPaddedClass} aria-label="오픈 전 체크">
      <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">오픈 전 체크</h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        아래를 순서대로 확인하면 실매장에서 막히는 경우가 줄어듭니다.
      </p>
      <ul className="mt-4 space-y-3">
        {items.map((item, index) => {
          const badge = statusBadge(item.status);
          return (
            <li
              key={item.id}
              className="flex gap-3 rounded-xl border border-zinc-100 bg-white/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/50"
            >
              <span
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                aria-hidden
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-zinc-900 dark:text-zinc-50">{item.title}</h3>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badge.className}`}>
                    {badge.label}
                  </span>
                </div>
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{item.detail}</p>
                {item.href && item.hrefLabel ? (
                  <Link
                    href={item.href}
                    className="mt-2 inline-flex text-sm font-bold text-chaya-primary underline-offset-2 hover:underline"
                  >
                    {item.hrefLabel}
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
