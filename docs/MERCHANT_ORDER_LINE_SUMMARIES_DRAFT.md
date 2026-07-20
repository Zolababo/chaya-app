# 점주 주문 큐 `items` 경량화 — 검토용 초안 (미적용)

> **상태:** 2026-06 성능 항목 **4번 종료 (옵션 C)** — 앱·DB 변경 없음.  
> **이 문서:** 향후 DB 작업 검토용 SQL 초안만 포함. **실행하지 마세요.**

---

## 4번 종료 요약 (옵션 C)

| 항목 | 결론 |
|------|------|
| 조사 | `listOrdersForMerchant`는 클라이언트에 `items`가 아닌 `lines: { name, quantity }[]`만 반환함 |
| UI | 점주 큐·2-pane 상세 모두 라인 단가·옵션·라인 메모 미사용 |
| 병목 | Supabase → Next 서버 구간에서 `orders.items` JSONB 전체 SELECT (최대 100건) |
| 옵션 C | PostgREST `.select()`만으로 jsonb 배열 필드 투영 불가 → **DB 작업 없이 체감 개선 한계**로 종료 |
| 코드 | **변경 없음** (`lib/orders/list-orders-for-merchant.ts` 유지) |

---

## 배경 — 왜 DB 작업이 필요한가

`orders.items` 한 줄 스키마(앱 기준): `{ id, name, price, quantity, notes? }`.

점주 큐 UI가 쓰는 것:

- `name`, `quantity` (→ `parseOrderLineSummaries`)
- 주문 단위: `total_price`, `guest_note`, `cancel_reason`

**안 쓰는 것:** 라인 `id`, `price`, `notes`, 옵션 배열(저장 구조에도 없음).

현재 앱은 서버에서 `items`를 읽은 뒤 `lines`로 잘라 API에 내려주므로 **브라우저 payload는 이미 슬림**합니다.  
절감하려면 **DB 읽기 시점**에서 `items` 대신 요약만 가져와야 합니다.

관련 코드 (참고, 변경 대상 아님):

- `apps/consumer-menu/lib/orders/list-orders-for-merchant.ts` — 목록 SELECT + `parseOrderLineSummaries`
- `apps/consumer-menu/lib/merchant/guest-order-context.ts` — `buildGuestOrderContexts()` 별도 SELECT (`completed` + `items`)

---

## 공통 헬퍼 (옵션 A·B·D 공유)

`format-order-line-summary.ts`의 `parseOrderLineSummaries()`와 동일 규칙:

- 이름: `name` → 없으면 `menu_name`
- 수량: `quantity` → 없으면 `qty` → 없으면 `1`
- 이름 없는 요소는 스킵
- 수량은 `floor`, 최소 `1`

```sql
-- 초안: supabase/migrations/YYYYMMDDHHMMSS_order_line_summaries_helper.sql
-- ⚠️ 검토용 — 적용하지 않음

CREATE OR REPLACE FUNCTION public.order_items_to_line_summaries(p_items jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $$
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'name', s.name,
        'quantity', greatest(1, floor(s.qty)::int)
      )
      ORDER BY s.ord
    ),
    '[]'::jsonb
  )
  FROM (
    SELECT
      t.ord,
      coalesce(
        nullif(btrim(t.elem->>'name'), ''),
        nullif(btrim(t.elem->>'menu_name'), '')
      ) AS name,
      coalesce(
        nullif(t.elem->>'quantity', '')::numeric,
        nullif(t.elem->>'qty', '')::numeric,
        1::numeric
      ) AS qty
    FROM jsonb_array_elements(
      CASE
        WHEN p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN '[]'::jsonb
        ELSE p_items
      END
    ) WITH ORDINALITY AS t(elem, ord)
  ) AS s
  WHERE s.name IS NOT NULL AND s.name <> '';
$$;

COMMENT ON FUNCTION public.order_items_to_line_summaries(jsonb) IS
  'orders.items → 점주 큐용 [{name, quantity}]. parseOrderLineSummaries 와 동일 규칙.';
```

---

## 옵션 A — `list_orders_for_merchant` RPC

### 목적

점주 주문 큐 목록을 **한 번의 RPC**로 가져오되, 행마다 `items` 대신 `lines`(요약 jsonb)만 반환.

### 앱 연동 시 (참고)

- `listOrdersForMerchant()` → `client.rpc('list_orders_for_merchant', { ... })`
- `parseRow()`에서 `raw.lines` 사용 (`items` 파싱 제거)
- 영업일 경계(`since`/`until`)는 기존처럼 **Node** `getTenantCurrentBusinessDayBounds()` 결과를 인자로 전달 (분석 RPC와 동일 패턴)

### SQL 초안

```sql
-- 초안: supabase/migrations/YYYYMMDDHHMMSS_list_orders_for_merchant_rpc.sql
-- ⚠️ 검토용 — 적용하지 않음

CREATE OR REPLACE FUNCTION public.list_orders_for_merchant(
  p_tenant_slug text,
  p_status text DEFAULT NULL,
  p_bucket text DEFAULT NULL,          -- 'cooking' | 'in_progress' | 'all_active'
  p_today boolean DEFAULT false,
  p_since timestamptz DEFAULT NULL,    -- p_today=true 일 때 필수
  p_until timestamptz DEFAULT NULL,
  p_limit int DEFAULT 100
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH filtered AS (
    SELECT
      o.id,
      o.order_no,
      o.created_at,
      o.status,
      o.table_no,
      o.table_session_id,
      o.guest_note,
      o.cancel_reason,
      o.total_price,
      o.guest_session_id,
      o.completed_at,
      public.order_items_to_line_summaries(o.items) AS lines,
      CASE
        WHEN p_today AND p_status = 'completed' THEN coalesce(o.completed_at, o.created_at)
        ELSE o.created_at
      END AS sort_at,
      (
        p_bucket IN ('cooking', 'in_progress', 'all_active')
        OR p_status IN ('pending', 'ready')
      ) AS sort_asc
    FROM public.orders o
    WHERE o.tenant_slug = p_tenant_slug
      AND (
        (p_bucket = 'cooking' AND o.status IN ('accepted', 'preparing'))
        OR (p_bucket = 'in_progress' AND o.status IN ('accepted', 'preparing', 'ready'))
        OR (p_bucket = 'all_active' AND o.status IN ('pending', 'accepted', 'preparing', 'ready'))
        OR (
          p_bucket IS NULL
          AND (p_status IS NULL OR o.status = p_status)
        )
      )
      AND (
        NOT coalesce(p_today, false)
        OR (
          p_since IS NOT NULL
          AND p_until IS NOT NULL
          AND (
            (
              p_status = 'completed'
              AND (
                (o.completed_at >= p_since AND o.completed_at < p_until)
                OR (o.completed_at IS NULL AND o.created_at >= p_since AND o.created_at < p_until)
              )
            )
            OR (
              p_status IS DISTINCT FROM 'completed'
              AND o.created_at >= p_since
              AND o.created_at < p_until
            )
          )
        )
      )
    ORDER BY sort_at ASC NULLS LAST
    LIMIT greatest(1, least(coalesce(p_limit, 100), 100))
  )
  SELECT coalesce(
    (
      SELECT jsonb_agg(
        to_jsonb(f) - 'sort_at' - 'sort_asc'
        ORDER BY
          CASE WHEN f.sort_asc THEN f.sort_at END ASC NULLS LAST,
          CASE WHEN NOT f.sort_asc THEN f.sort_at END DESC NULLS LAST
      )
      FROM filtered f
    ),
    '[]'::jsonb
  );
$$;

REVOKE ALL ON FUNCTION public.list_orders_for_merchant(
  text, text, text, boolean, timestamptz, timestamptz, int
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.list_orders_for_merchant(
  text, text, text, boolean, timestamptz, timestamptz, int
) TO service_role;

COMMENT ON FUNCTION public.list_orders_for_merchant IS
  '점주 주문 큐. items 대신 lines 요약만 반환. service_role 전용.';
```

### 검토 메모 (A)

| 장점 | 단점 |
|------|------|
| `items` 원본을 wire에서 안 읽음 | 필터·정렬 로직이 SQL에 중복 (앱 `buildQuery`와 동기화 필요) |
| 기존 테이블 스키마 변경 없음 | `cancel_reason`/`completed_at` 미적용 DB 폴백은 RPC에서 별도 처리 또는 앱 fallback 유지 |
| `merchant_analytics_*` RPC와 같은 운영 패턴 | 매 조회마다 jsonb 집계 CPU (B보다 읽기 비용 큼) |

**ORDER BY 주의:** 위 초안은 `sort_asc` 플래그로 pending/ready 탭 오름차순을 흉내 냅니다. 적용 전 `list-orders-for-merchant.ts`의 `activeQueue` 분기와 **동일 결과**인지 샘플 데이터로 검증 필요.

---

## 옵션 B — `line_summaries` 컬럼 (INSERT 시 저장)

### 목적

`items`는 손님·분석·감사용으로 유지하고, 점주 목록·손님 방문 요약용 **`line_summaries jsonb`** 를 쓰기 시점에 미리 저장.

### SQL 초안

```sql
-- 초안: supabase/migrations/YYYYMMDDHHMMSS_orders_line_summaries_column.sql
-- ⚠️ 검토용 — 적용하지 않음

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS line_summaries jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.orders.line_summaries IS
  '점주 큐·손님 요약용 [{name,quantity}]. items 와 동기. INSERT/UPDATE 시 트리거로 채움.';

-- 형식 검증 (선택)
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_line_summaries_is_array;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_line_summaries_is_array
  CHECK (jsonb_typeof(line_summaries) = 'array');

-- items 변경 시 line_summaries 동기
CREATE OR REPLACE FUNCTION public.orders_sync_line_summaries()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.line_summaries := public.order_items_to_line_summaries(NEW.items);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_sync_line_summaries ON public.orders;

CREATE TRIGGER trg_orders_sync_line_summaries
  BEFORE INSERT OR UPDATE OF items ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.orders_sync_line_summaries();

-- 기존 행 백필 (대량 테이블이면 배치 권장)
UPDATE public.orders
SET line_summaries = public.order_items_to_line_summaries(items)
WHERE line_summaries = '[]'::jsonb
   OR line_summaries IS NULL;
```

### 앱 연동 시 (참고)

| 위치 | 변경 |
|------|------|
| `list-orders-for-merchant.ts` SELECT | `items` → `line_summaries`, `parseRow`는 `lines: raw.line_summaries` |
| `submit-guest-order.ts` | 트리거가 채우면 **INSERT 변경 불필요** (트리거 없으면 INSERT 시 함께 쓰기) |
| `orders_guest_insert` RLS | `line_summaries`는 트리거가 채우므로 정책 변경 불필요 |

### 검토 메모 (B)

| 장점 | 단점 |
|------|------|
| 읽기 시 jsonb 집계 없음 (인덱스·TOAST 절감) | 컬럼 + 트리거 + 백필 마이그레이션 |
| PostgREST `.select('..., line_summaries')` 로 RPC 없이 해결 | `items`와 이중 저장 (드리프트 방지 위해 트리거 필수) |
| `buildGuestOrderContexts`도 같은 컬럼만 SELECT하면 됨 | `store_visits.items`·`tenant_guest_rollups.last_items`는 별도 (아래 D 참고) |

---

## 옵션 D — `buildGuestOrderContexts()` 과거 `completed` 조회 통합 검토

### 현재 동작

`/live/orders` 한 요청 안에서:

1. `listOrdersForMerchant` — 큐 최대 100건 + **`items`**
2. `buildGuestOrderContexts` — 큐에 있는 `guest_session_id` 집합에 대해 **`completed` 전체 이력** 재조회 + **`items`**

```sql
-- 앱이 실질적으로 하는 쿼리 (의사 코드)
SELECT id, completed_at, created_at, total_price, items, guest_session_id
FROM orders
WHERE tenant_slug = $1
  AND status = 'completed'
  AND guest_session_id IN ($sessions)
ORDER BY completed_at ASC;
```

이력에서 쓰는 필드:

| 필드 | 용도 |
|------|------|
| `id` | 현재 주문 제외 (`prior` 계산) |
| `completed_at` | 방문 횟수·7/30/90일 빈도·지난 방문일 |
| `total_price` | 지난 방문 금액 |
| `items` → `lines` | `lastVisitItemsSummary` (메뉴명 2개 + `외 N개`) |
| `guest_session_id` | 세션별 그룹 |

**풀 `items`가 필요한 UI는 없음** — 마지막 방문 메뉴 요약도 `name`만 사용.

### D-1. 옵션 B만 적용 (가장 단순)

`buildGuestOrderContexts` SELECT를:

```text
items  →  line_summaries
```

로 바꾸고 `parseOrderLineSummaries(last.line_summaries)` 호출.

- **별도 RPC 불필요**
- 옵션 A와 **독립적으로** B만으로 D의 절반 이상 해결

### D-2. 옵션 A와 같은 RPC 패턴 — `merchant_guest_completed_history`

목록 RPC와 **함수는 분리**, 헬퍼 `order_items_to_line_summaries`만 공유.

```sql
-- 초안: supabase/migrations/YYYYMMDDHHMMSS_merchant_guest_completed_history_rpc.sql
-- ⚠️ 검토용 — 적용하지 않음

CREATE OR REPLACE FUNCTION public.merchant_guest_completed_history(
  p_tenant_slug text,
  p_guest_session_ids text[]
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'guest_session_id', o.guest_session_id,
        'completed_at', coalesce(o.completed_at, o.created_at),
        'created_at', o.created_at,
        'total_price', o.total_price,
        'lines', public.order_items_to_line_summaries(o.items)
      )
      ORDER BY coalesce(o.completed_at, o.created_at) ASC
    ),
    '[]'::jsonb
  )
  FROM public.orders o
  WHERE o.tenant_slug = p_tenant_slug
    AND o.status = 'completed'
    AND o.guest_session_id IS NOT NULL
    AND o.guest_session_id = ANY(p_guest_session_ids);
$$;

REVOKE ALL ON FUNCTION public.merchant_guest_completed_history(text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.merchant_guest_completed_history(text, text[]) TO service_role;

COMMENT ON FUNCTION public.merchant_guest_completed_history IS
  '점주 큐 guestContext — 세션별 completed 이력. lines 요약만. service_role 전용.';
```

`buildGuestOrderContexts` → `client.rpc('merchant_guest_completed_history', { ... })` 후 기존 `buildContextForOrder` 로직 유지.

### D-3. 목록 RPC + 손님 이력을 **한 RPC로 합치기** — 비권장

이론상 `list_orders_for_merchant` 응답에 `guest_context`를 붙일 수 있으나:

| 문제 | 설명 |
|------|------|
| 관심사 혼합 | 큐 필터(탭·영업일)와 세션 이력(다른 WHERE)이 다름 |
| 중복 전송 | 같은 세션 손님이 큐에 여러 건이면 이력이 행마다 반복될 수 있음 |
| 캐시 | `/live/orders` 탭별 캐시와 guest 이력 갱신 주기가 다름 |

**권장:** 목록 RPC(A)와 이력 RPC(D-2)는 **분리**, 공통 헬퍼만 공유.  
또는 **B만** 적용해 두 SELECT 모두 `line_summaries`로 통일 (RPC 0개).

### D-4. `tenant_guest_rollups.last_items` 로 대체 가능한가?

`tenant_guest_rollups`에 `last_items jsonb`가 있으나:

- `buildGuestOrderContexts`는 **전체 completed 이력**으로 `visitNumber`, `visitsLast7/30/90` 계산
- rollup은 **마지막 1건**만 — **대체 불가**
- 다만 향후 rollup에 `last_line_summaries`를 두고 **지난 방문 한 줄 UI만** rollup에서 읽도록 줄이는 건 가능 (별도 설계)

### 옵션 D 종합 판단

| 조합 | 권장도 | 요약 |
|------|--------|------|
| **B만** | ★★★ | 앱 SELECT 2곳 `line_summaries`로 변경. RPC 0. D 해결 포함 |
| **A + D-2** | ★★☆ | 읽기 집계를 DB로. 마이그레이션 2함수, 앱 rpc 2곳 |
| **A만** | ★☆☆ | 큐만 개선, `buildGuestOrderContexts`는 여전히 `items` |
| **A+B+D 한 RPC** | ✗ | 유지보수·payload 비효율 |

---

## A vs B 선택 가이드

| 기준 | 옵션 A (RPC) | 옵션 B (컬럼) |
|------|----------------|-----------------|
| 스키마 변경 | 없음 (함수만) | `orders.line_summaries` + 트리거 |
| 읽기 CPU | 매번 jsonb 집계 | 저장 시 1회 |
| 앱 변경량 | `listOrdersForMerchant` + (선택) guest RPC | SELECT 컬럼명 2곳 |
| 손님 INSERT 경로 | 영향 없음 | 트리거가 자동 동기 |
| 분석 `items` 스캔 | 별도 (`merchant_analytics_top_menus` 등) | 별도 (변화 없음) |

**실무 제안:** 먼저 **B** 검토 → 트리거·백필 부담이 크면 **A + D-2** (공통 헬퍼 1개 + RPC 2개).

---

## 적용 시 체크리스트 (나중에)

- [ ] `order_items_to_line_summaries` 단위 테스트: `parseOrderLineSummaries` fixture와 결과 일치
- [ ] pending/ready 탭 정렬 방향 A RPC vs 현재 앱 동일성
- [ ] `cancel_reason`/`completed_at`/`guest_session_id` 미적용 구 DB fallback 정책
- [ ] `docs/SUPABASE_MIGRATIONS_CHECKLIST.md`에 파일 번호 추가
- [ ] 스테이징에서 `/live/orders` payload 크기 before/after (Network)
- [ ] 프로덕션 배포 **후** Supabase SQL 적용 (Vercel만으로 DB 불변)

---

## 관련 문서

- `docs/MERCHANT_PERFORMANCE.md` — 점주 성능 P0~P3
- `docs/SUPABASE_MIGRATIONS_CHECKLIST.md` — 수동 마이그레이션 순서
- 성능 항목 4번 조사 (2026-06) — 옵션 C로 종료, 본 문서가 후속 DB 초안
