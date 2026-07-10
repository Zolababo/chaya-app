"use client";

import { useActionState } from "react";
import { Copy, Share2, Store } from "lucide-react";

import { quickOpenStoreAction } from "./actions";
import type { QuickOpenResult } from "@/lib/platform/ops-quick-open-store";

const quickOpenInitialState: QuickOpenResult = {
  ok: false,
  code: "idle",
  message: "",
};

const FIELD =
  "mt-2 w-full rounded-xl border border-ops-border bg-ops-surface-2 px-4 py-3.5 text-base text-ops-text outline-none placeholder:text-[#6B7280] focus:border-[#5B6BF8]";
const LABEL = "block text-sm font-semibold text-ops-text";

function CopyRow({ label, value }: { label: string; value: string }) {
  const onCopy = async () => {
    try {
      await navigator.clipboard?.writeText(value);
    } catch {
      /* ignore */
    }
  };

  const onShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: label,
          text: value,
          url: value.startsWith("http") ? value : undefined,
        });
        return;
      }
      await onCopy();
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="rounded-xl border border-ops-border bg-ops-surface-2 p-3">
      <p className="text-xs font-semibold text-ops-subtle">{label}</p>
      <p className="mt-1 break-all font-mono text-sm text-ops-text">{value}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => void onCopy()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-ops-border px-3 text-xs font-bold text-ops-text"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden />
          복사
        </button>
        <button
          type="button"
          onClick={() => void onShare()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-ops-border px-3 text-xs font-bold text-ops-text"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden />
          공유
        </button>
      </div>
    </div>
  );
}

function SuccessPanel({ result }: { result: Extract<QuickOpenResult, { ok: true }> }) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
        <p className="text-lg font-bold text-emerald-100">매장 개설 완료</p>
        <p className="mt-1 text-sm text-emerald-200/90">
          <strong>{result.storeName}</strong> · 슬러그 <span className="font-mono">{result.tenantSlug}</span>
        </p>
        <p className="mt-2 text-xs text-emerald-200/80">
          샘플 메뉴 {result.menuCount}개 · 테이블 {result.tableCode} · 승인 완료
        </p>
      </div>

      {result.credential.channel === "email" ? (
        <>
          <CopyRow label="점주 로그인 — 이메일" value={result.credential.email} />
          <CopyRow label="임시 비밀번호 (사장님께 전달)" value={result.credential.password} />
        </>
      ) : (
        <CopyRow label="점주 로그인 — 휴대폰" value={result.credential.phone} />
      )}

      <CopyRow label="점주 로그인 링크" value={result.loginUrl} />
      <CopyRow label="손님 메뉴 URL" value={result.guestUrl} />
      <CopyRow label="QR 인쇄" value={result.printUrl} />

      <p className="text-xs leading-relaxed text-ops-muted">
        사장님 폰에서 로그인 링크를 열고 → 홈 화면에 추가하세요. 메뉴·QR은 점주앱 더보기에서 바로 수정할 수
        있습니다.
      </p>

      <a
        href="/ops/quick-open"
        className="flex min-h-[52px] items-center justify-center rounded-xl border border-ops-border bg-ops-surface-2 text-sm font-bold text-ops-text"
      >
        다른 매장 열기
      </a>
    </div>
  );
}

type ClientProps = {
  useSms: boolean;
};

export function OpsQuickOpenClient({ useSms }: ClientProps) {
  const [state, formAction, pending] = useActionState(quickOpenStoreAction, quickOpenInitialState);

  if (state.ok) {
    return <SuccessPanel result={state} />;
  }

  const errorMessage = !state.ok && state.code !== "idle" ? state.message : null;

  return (
    <form action={formAction} className="space-y-5">
      <div>
        <label className={LABEL} htmlFor="store_name">
          가게 이름
        </label>
        <input
          id="store_name"
          name="store_name"
          required
          minLength={2}
          maxLength={80}
          placeholder="예: 북창동 비빔밥"
          className={FIELD}
          autoComplete="organization"
        />
        <p className="mt-1.5 text-xs text-ops-muted">한글 OK · 손님·QR 화면에 표시됩니다</p>
      </div>

      {useSms ? (
        <div>
          <label className={LABEL} htmlFor="phone">
            사장님 휴대폰
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            required
            inputMode="tel"
            placeholder="01012345678"
            className={FIELD}
            autoComplete="tel-national"
          />
        </div>
      ) : (
        <div>
          <label className={LABEL} htmlFor="email">
            사장님 이메일 (로그인 ID)
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            placeholder="owner@example.com"
            className={FIELD}
            autoComplete="off"
          />
          <p className="mt-1.5 text-xs text-ops-muted">비밀번호는 자동 생성되어 완료 화면에 표시됩니다</p>
        </div>
      )}

      <details className="rounded-xl border border-ops-border bg-ops-surface-2 p-3 text-sm text-ops-subtle">
        <summary className="cursor-pointer font-semibold text-ops-text">고급 — 슬러그 직접 지정 (선택)</summary>
        <input
          name="slug_hint"
          maxLength={120}
          placeholder="예: bukchang-bibim (비우면 자동)"
          className={`${FIELD} mt-3 font-mono text-sm`}
        />
      </details>

      {errorMessage ? (
        <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {errorMessage}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-[#5B6BF8] text-base font-extrabold text-white disabled:opacity-60"
      >
        <Store className="h-5 w-5" strokeWidth={2.25} aria-hidden />
        {pending ? "개설 중…" : "현장에서 매장 열기"}
      </button>
    </form>
  );
}
