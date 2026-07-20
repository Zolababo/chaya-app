"use client";

import {
  Armchair,
  Bell,
  Headphones,
  KeyRound,
  Pencil,
  Printer,
  Smartphone,
} from "lucide-react";

import { MerchantMoreHoursAccordion } from "@/components/merchant-more-hours-accordion";
import { MerchantMoreHubLogout } from "@/components/merchant-more-hub-logout";
import {
  MerchantSettingsChevron,
  MerchantSettingsIconBox,
  MerchantSettingsRow,
  MerchantSettingsRowDivider,
  MerchantSettingsSection,
} from "@/components/merchant-settings-sheet-ui";
import { merchantLoginUsesSms } from "@/lib/merchant/merchant-login-mode";
import type { MerchantSettingsSheetSnapshot } from "@/lib/merchant/merchant-settings-sheet-types";

type Props = MerchantSettingsSheetSnapshot & {
  /** 오버레이에서 하위 화면으로 이동할 때 닫기 */
  onNavigate?: () => void;
};

/** `/more` 허브 — Claude 목업 (영업 설정만 펼치기) */
export function MerchantMoreHubContent({
  tenant,
  ordersAccepting,
  breakStart,
  breakEnd,
  businessOpen,
  businessClose,
  salesDayCutoff,
  tableCount,
  canManageTables,
  canManageHours,
  onNavigate,
}: Props) {
  const base = `/m/${encodeURIComponent(tenant)}`;
  const useSms = merchantLoginUsesSms();

  return (
    <div className="space-y-0">
      <MerchantSettingsSection label="매장 운영">
        <MerchantSettingsRow
          href={`${base}/more/store`}
          onClick={onNavigate}
          icon={<MerchantSettingsIconBox icon={Pencil} accent="orange" />}
          title="매장 정보"
          sub="매장명 · 로고"
          trailing={<MerchantSettingsChevron />}
        />
        <MerchantSettingsRowDivider />
        <MerchantMoreHoursAccordion
          tenant={tenant}
          ordersAccepting={ordersAccepting}
          breakStart={breakStart}
          breakEnd={breakEnd}
          businessOpen={businessOpen}
          businessClose={businessClose}
          salesDayCutoff={salesDayCutoff}
          canEdit={canManageHours}
        />
        {canManageTables ? (
          <>
            <MerchantSettingsRowDivider />
            <MerchantSettingsRow
              href={`${base}/tables`}
              onClick={onNavigate}
              icon={<MerchantSettingsIconBox icon={Armchair} accent="blue" />}
              title="테이블 · QR"
              sub="추가 · 삭제 · QR 보기"
              trailing={
                <>
                  {tableCount != null ? (
                    <span className="text-[13px] font-bold text-[#9CA3AF]">{tableCount}개</span>
                  ) : null}
                  <MerchantSettingsChevron />
                </>
              }
            />
          </>
        ) : null}
      </MerchantSettingsSection>

      <MerchantSettingsSection label="알림">
        <MerchantSettingsRow
          href={`${base}/more/notifications`}
          onClick={onNavigate}
          icon={<MerchantSettingsIconBox icon={Bell} accent="orange" />}
          title="주문 알림"
          sub="알림음 · 진동 · 푸시"
          trailing={<MerchantSettingsChevron />}
        />
        <MerchantSettingsRowDivider />
        <MerchantSettingsRow
          href={`${base}/more/kitchen-printer`}
          onClick={onNavigate}
          icon={<MerchantSettingsIconBox icon={Printer} accent="orange" />}
          title="주방 프린터"
          sub="ESC/POS · 브리지 1회 설치"
          trailing={<MerchantSettingsChevron />}
        />
      </MerchantSettingsSection>

      <MerchantSettingsSection label="계정 및 보안">
        {!useSms ? (
          <>
            <MerchantSettingsRow
              href={`${base}/more/account`}
              onClick={onNavigate}
              icon={<MerchantSettingsIconBox icon={KeyRound} accent="gray" />}
              title="비밀번호 변경"
              trailing={<MerchantSettingsChevron />}
            />
            <MerchantSettingsRowDivider />
          </>
        ) : null}
        <MerchantSettingsRow
          href={`${base}/more/staff`}
          onClick={onNavigate}
          icon={<MerchantSettingsIconBox icon={Smartphone} accent="gray" />}
          title="로그인 기기"
          sub="이 기기 · 로그아웃"
          trailing={<MerchantSettingsChevron />}
        />
      </MerchantSettingsSection>

      <MerchantSettingsSection label="고객센터">
        <MerchantSettingsRow
          href={`${base}/more/support`}
          onClick={onNavigate}
          icon={<MerchantSettingsIconBox icon={Headphones} accent="gray" />}
          title="고객센터"
          sub="이메일 문의"
          trailing={<MerchantSettingsChevron />}
        />
      </MerchantSettingsSection>

      <MerchantMoreHubLogout />

      <p className="pb-2 pt-3 text-center text-[11px] font-medium text-[#9CA3AF]">
        © 2026 CHAYA Platform
      </p>
    </div>
  );
}
