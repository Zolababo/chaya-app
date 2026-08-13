import type { MerchantOrderStatus } from "@/lib/orders/merchant-status-constants";

export type MerchantOrderQuickAction = {
  status: MerchantOrderStatus;
  label: string;
  tone: "primary" | "neutral" | "danger";
  confirm?: string;
};

/**
 * 주문 카드 — 3단계 버튼 (주문→준비중→서빙 완료→결제 완료).
 * accepted·preparing 모두 「서빙 완료」 버튼으로 통합.
 * 테이블 세션 주문은 개별 결제 버튼 없음 — 테이블 결제 스트립 사용.
 * `simple`: 주 버튼을 「다음 단계」로 (매장 공유 심플 모드). DB status는 동일.
 */
export function merchantOrderQuickActions(
  current: string,
  opts?: { tableSessionPay?: boolean; simple?: boolean },
): MerchantOrderQuickAction[] {
  const tableSessionPay = opts?.tableSessionPay === true;
  const simple = opts?.simple === true;
  switch (current) {
    case "pending":
      return [
        { status: "preparing", label: simple ? "다음 단계" : "준비중", tone: "primary" },
        { status: "cancelled", label: "주문 취소", tone: "danger" },
      ];
    case "accepted":
    case "preparing":
      return [
        { status: "ready", label: simple ? "다음 단계" : "서빙 완료", tone: "primary" },
        { status: "cancelled", label: "주문 취소", tone: "danger" },
      ];
    case "ready":
      if (tableSessionPay) return [];
      return [{ status: "completed", label: simple ? "다음 단계 · 결제" : "결제", tone: "primary" }];
    default:
      return [];
  }
}
