import Link from "next/link";

import { OpsConsoleFrame } from "@/components/ops/ops-console-frame";
import { merchantLoginUsesSms } from "@/lib/merchant/merchant-login-mode";
import { requirePlatformOperator } from "@/lib/platform/require-platform-operator";

import { OpsQuickOpenClient } from "./ops-quick-open-client";

export const dynamic = "force-dynamic";

export default async function OpsQuickOpenPage() {
  await requirePlatformOperator("/ops/quick-open");
  const useSms = merchantLoginUsesSms();

  return (
    <OpsConsoleFrame bare>
      <div className="mx-auto max-w-lg">
        <div className="mb-6">
          <Link href="/ops/dashboard" className="text-sm font-semibold text-ops-subtle underline">
            ← ops
          </Link>
          <h1 className="mt-3 text-2xl font-extrabold text-ops-text">현장 매장 개설</h1>
          <p className="mt-2 text-sm leading-relaxed text-ops-subtle">
            영업 중 그 자리에서 <strong className="text-ops-text">가게 이름 + 사장님 연락처</strong>만 입력하세요.
            계정·승인·샘플 메뉴·테이블 QR까지 한 번에 열립니다.
          </p>
        </div>

        <OpsQuickOpenClient useSms={useSms} />

        <p className="mt-8 text-center text-xs text-ops-muted">
          정밀 관리는{" "}
          <Link href="/ops/merchants" className="font-semibold text-ops-subtle underline">
            점주 멤버십
          </Link>
          에서
        </p>
      </div>
    </OpsConsoleFrame>
  );
}
