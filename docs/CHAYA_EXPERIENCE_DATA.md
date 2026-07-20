# CHAYA 경험 데이터 OS

**우선순위:** 파일럿 단계에서 P0(점주 계정) 다음 축으로 **방문 데이터 설계·확장**이 P2(셀프 가입)보다 앞선다 — `docs/CHAYA_PRODUCT_PRIORITY_PILOT.md` 순서 3.

**마이그레이션:** `20260604120000_consumer_experience_events.sql` · **`20260606120000_merchant_guest_visits.sql`**

## 방문 1사이클 (점주·분석 정본)

**현장 QR 주문:** 손님 주문 접수 → 점주 **`status=completed`(결제완료)** = **방문 1건**.

| 개념 | 근거 |
|------|------|
| 방문 사이클 | `orders.status = completed` 1행 (`store_visits` 1:1) |
| N번째 방문 | 동일 `guest_session_id` 누적 결제완료 횟수 (평생) |
| 재방문 손님 | 결제완료 2회 이상 (평생) |
| 단골 (UI) | **활성 단골** — 최근 **90일** 내 결제완료 **3회 이상** |
| 방문 빈도 (F) | 최근 7·30·90일 결제완료 횟수 (분석·주문 큐 보조) |

**같은 날** 점심·저녁 각각 결제완료 → **방문 2회**.

점주 주문 큐는 **접수(`pending`) 시점부터** 과거 결제완료만 보고 「N번째 방문·단골·지난 주문」 표시 (서비스·결제 시 감사 인사용).

## 이벤트 (보조)

| event_type | 시점 |
|------------|------|
| `qr_scan` | 메뉴판 홈 (탭당 1회) — **점주 KPI 아님** |
| `order_placed` | 주문 접수 성공 |
| `revisit` | 새 탭 재진입 (스캔 이벤트 보조) |

분석·점주 UI는 **`orders` / `store_visits` / `tenant_guest_rollups`** 가 정본.

## DB

| 테이블 | 용도 |
|--------|------|
| `orders.completed_at` | 결제완료 시각 |
| `store_visits` | 결제완료 1건당 1행, `visit_number` |
| `tenant_guest_rollups` | 매장×세션 누적 (서버 upsert) |

INSERT는 **service role**만. 점주 UI에는 **가명 `#ABC`** 만 노출.

## guest_session

- `/t/{tenant}/layout` — `GuestSessionInit`
- `chaya_guest_session` localStorage + 쿠키

**유지:** 주문 URL에 세션 미노출(C6 전).

## 점주 주문 큐 — 손님 카드 (선호메뉴·단골)

**식별:** `guest_session_id` = 동일 브라우저·기기 추정치(다른 폰·시크릿 탭 = 다른 손님). 로그인 병합 전까지 **추정치**로 취급.

| UI | 조건 | 코드 상수 |
|----|------|-----------|
| **단골** 배지 | 최근 90일 결제완료 **3회+** | `GUEST_ACTIVE_REGULAR_*` |
| **선호메뉴** 한 줄 | 누적 방문 **3회+** & 최다 `menu_id` 수량 **50%+** & 1위 **동률 없음** & 메뉴판에 `id` 존재 | `GUEST_PREFERRED_MENU_*` |
| **최근 메뉴** 한 줄 | 선호 조건 미달 | `지난번 {날짜} · {금액} · {메뉴}` |

**집계 규칙 (고정):**

- **대상 주문:** `orders.status = completed` 만 (취소·진행 중 제외).
- **선호메뉴 품목:** `orders.items[].id`(menu_id)별 **line quantity 합**. 한 주문에 메뉴 2개면 **각각** 누적(세트 1회 아님).
- **표시 이름:** 동일 `menu_id`의 **가장 최근** 주문에 기록된 `name`.
- **기간:** 기본 **전체 누적** (`GUEST_PREFERRED_MENU_LOOKBACK_DAYS = null`). 롤링(예: 180일) 전환 시 상수만 변경.
- **단종:** `ChayaMenus`에 없는 `menu_id` → 선호 라벨 숨김, 최근 메뉴만 표시.
- **계산 시점:** 주문 큐 렌더 시 세션별 **배치 조회** (`buildGuestOrderContexts`). 접수·조리 상태 변경 경로와 분리.

**임계값 시뮬레이션 (배포·튜닝 전 권장):**

```bash
# SUPABASE URL + SERVICE_ROLE 필요
node apps/consumer-menu/scripts/simulate-guest-insight-thresholds.mjs demo
```

출력: 세션 수 대비 `3회+` / `활성 단골` / `선호메뉴` 비율(%). 대략 **10–30%** 가 읽기 좋음.

## 개인정보·점주 노출

- 손님 화면: `footer.dataNotice` — 이용 데이터가 매장 서비스 개선에 쓰인다는 안내.
- 점주 화면: 익명 `#가명` + **주문·방문 패턴**(선호메뉴 등) — 매장 운영 목적의 **행동 요약**.
- 법무·약관: 규모 확대 전 **개인정보처리방침**에 익명 세션·주문 패턴의 수집·매장 제공 사실 반영 필요(제품 백로그).
