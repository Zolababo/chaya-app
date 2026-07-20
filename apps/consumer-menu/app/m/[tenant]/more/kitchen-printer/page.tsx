import { Printer } from "lucide-react";

import { MerchantMoreSubPageBack } from "@/components/merchant-more-sub-page-back";
import { MerchantMoreSubPageShell } from "@/components/merchant-more-sub-page-shell";
import {
  createKitchenPairingCodeFromForm,
  revokeKitchenPrintDeviceFromForm,
  setKitchenPrintEnabledFromForm,
} from "@/app/m/[tenant]/more/kitchen-printer/actions";
import { requireMerchantForTenant } from "@/lib/merchant/merchant-access";
import { canManageKitchenPrint } from "@/lib/merchant/merchant-role-capabilities";
import { listKitchenPrintDevices } from "@/lib/kitchen-print/pairing";
import { fetchTenantStoreSettings } from "@/lib/tenant/tenant-store-settings";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ tenant: string }>;
  searchParams: Promise<{ e?: string; ok?: string; code?: string; exp?: string }>;
};

function flashMessage(
  ok?: string,
  e?: string,
): { kind: "ok" | "error"; text: string } | null {
  if (e === "forbidden") return { kind: "error", text: "이 작업을 할 권한이 없습니다." };
  if (e === "no_service" || e === "db") {
    return { kind: "error", text: "저장하지 못했습니다. DB 마이그레이션 적용 여부를 확인해 주세요." };
  }
  if (e) return { kind: "error", text: "요청을 처리하지 못했습니다. 다시 시도해 주세요." };
  if (ok === "enabled") return { kind: "ok", text: "주방 자동 출력을 켰습니다." };
  if (ok === "disabled") return { kind: "ok", text: "주방 자동 출력을 껐습니다." };
  if (ok === "pairing") return { kind: "ok", text: "페어링 코드를 발급했습니다. 10분 안에 브리지에 입력하세요." };
  if (ok === "revoked") return { kind: "ok", text: "프린터 연결을 해제했습니다." };
  return null;
}

function formatSeen(iso: string | null): string {
  if (!iso) return "아직 접속 없음";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  const ageSec = Math.floor((Date.now() - t) / 1000);
  if (ageSec < 60) return "방금 접속";
  if (ageSec < 3600) return `${Math.floor(ageSec / 60)}분 전 접속`;
  return new Date(t).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

export default async function MerchantKitchenPrinterPage({ params, searchParams }: Props) {
  const { tenant } = await params;
  const sp = await searchParams;
  const { role } = await requireMerchantForTenant(tenant);
  const canEdit = canManageKitchenPrint(role);
  const tEnc = encodeURIComponent(tenant);
  const settings = await fetchTenantStoreSettings(tenant);
  const devices = await listKitchenPrintDevices(tenant);
  const flash = flashMessage(sp.ok, sp.e);
  const pairingCode = sp.ok === "pairing" && sp.code ? sp.code : null;

  return (
    <MerchantMoreSubPageShell>
      <MerchantMoreSubPageBack href={`/m/${tEnc}/more`} label="주방 프린터" />

      <div className="mb-4 flex items-start gap-3 rounded-2xl border border-chaya-border/60 bg-zinc-50 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900/50">
        <Printer className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" aria-hidden />
        <div className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          <p className="font-bold text-zinc-900 dark:text-zinc-100">ESC/POS 브리지 1회 설치</p>
          <p className="mt-1 text-[13px]">
            매장 PC에 CHAYA 프린터 연결 프로그램을 설치하면, QR 주문이 들어올 때 주방에 바로
            출력됩니다. 이 PC는 켜 두세요.
          </p>
        </div>
      </div>

      {flash ? (
        <p
          className={[
            "mb-4 rounded-xl px-3 py-2 text-sm font-semibold",
            flash.kind === "ok"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200",
          ].join(" ")}
          role="status"
        >
          {flash.text}
        </p>
      ) : null}

      {pairingCode ? (
        <div className="mb-4 rounded-2xl border-2 border-orange-300 bg-orange-50 px-4 py-5 text-center dark:border-orange-700 dark:bg-orange-950/30">
          <p className="text-xs font-bold text-orange-800 dark:text-orange-200">페어링 코드</p>
          <p className="mt-2 font-mono text-4xl font-black tracking-[0.35em] text-orange-950 dark:text-orange-50">
            {pairingCode}
          </p>
          <p className="mt-2 text-xs text-orange-800/80 dark:text-orange-200/80">10분 안에 브리지에 입력</p>
        </div>
      ) : null}

      <section className="mb-6 space-y-3">
        <h2 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">자동 출력</h2>
        <p className="text-[13px] text-zinc-600 dark:text-zinc-400">
          현재:{" "}
          <strong>{settings.kitchenPrintEnabled ? "켜짐" : "꺼짐"}</strong>
          {!settings.kitchenPrintEnabled
            ? " — 켜면 새 주문이 출력 대기열에 들어갑니다."
            : " — 브리지가 연결되어 있으면 주방에 출력됩니다."}
        </p>
        {canEdit ? (
          <form action={setKitchenPrintEnabledFromForm} className="flex gap-2">
            <input type="hidden" name="tenant_slug" value={tenant} />
            <input
              type="hidden"
              name="enabled"
              value={settings.kitchenPrintEnabled ? "0" : "1"}
            />
            <button
              type="submit"
              className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-bold text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {settings.kitchenPrintEnabled ? "자동 출력 끄기" : "자동 출력 켜기"}
            </button>
          </form>
        ) : null}
      </section>

      <section className="mb-6 space-y-3">
        <h2 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">브리지 연결</h2>
        <ol className="list-decimal space-y-1 pl-5 text-[13px] text-zinc-600 dark:text-zinc-400">
          <li>매장 PC에서 브리지 프로그램을 실행합니다.</li>
          <li>아래 「페어링 코드 발급」을 누릅니다.</li>
          <li>코드와 프린터 IP(기본 포트 9100)를 브리지에 입력한 뒤 테스트 인쇄합니다.</li>
        </ol>
        {canEdit ? (
          <form action={createKitchenPairingCodeFromForm}>
            <input type="hidden" name="tenant_slug" value={tenant} />
            <button
              type="submit"
              className="rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white"
            >
              페어링 코드 발급
            </button>
          </form>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">연결된 기기</h2>
        {devices.length === 0 ? (
          <p className="text-[13px] text-zinc-500">아직 연결된 브리지가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {devices.map((d) => {
              const online =
                d.status === "active" &&
                d.last_seen_at &&
                Date.now() - Date.parse(d.last_seen_at) < 90_000;
              return (
                <li
                  key={d.id}
                  className="rounded-xl border border-chaya-border/60 px-3 py-3 dark:border-zinc-700"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {d.name}
                        <span
                          className={[
                            "ml-2 text-[11px] font-semibold",
                            d.status === "revoked"
                              ? "text-zinc-400"
                              : online
                                ? "text-emerald-600"
                                : "text-amber-600",
                          ].join(" ")}
                        >
                          {d.status === "revoked" ? "해제됨" : online ? "연결됨" : "끊김"}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[12px] text-zinc-500">{formatSeen(d.last_seen_at)}</p>
                      {d.last_error ? (
                        <p className="mt-1 text-[12px] text-red-600 dark:text-red-400">{d.last_error}</p>
                      ) : null}
                    </div>
                    {canEdit && d.status === "active" ? (
                      <form action={revokeKitchenPrintDeviceFromForm}>
                        <input type="hidden" name="tenant_slug" value={tenant} />
                        <input type="hidden" name="device_id" value={d.id} />
                        <button
                          type="submit"
                          className="shrink-0 text-[12px] font-bold text-zinc-500 underline"
                        >
                          연결 해제
                        </button>
                      </form>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </MerchantMoreSubPageShell>
  );
}
