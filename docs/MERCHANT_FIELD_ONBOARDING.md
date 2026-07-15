# 현장 온보딩: 운영자가 매장을 바로 열 때 (전체 그림)

CHAYA는 **가게(테넌트) 전용 DB 테이블**이 없고, **`tenant_slug` 문자열**이 곧 매장 식별자입니다. 손님·점주 URL이 이 문자열을 공유합니다.

**배포 순서:** Supabase에 `20260512120000_merchant_tenant_members_approved_at.sql` 을 적용한 뒤, 이 승인 로직이 포함된 앱을 배포하세요. (컬럼 없이 새 앱만 올리면 API 조회가 실패할 수 있습니다.)

## 한 장 요약

| 경로 | 언제 쓰나 | 입력 | 결과 |
|------|-----------|------|------|
| **`/ops/quick-open`** (권장·현장) | 영업 중 그 자리에서 매장 열기 | 가게 이름 + 사장님 연락처 | 자동 슬러그·**즉시 승인**·샘플 메뉴·테이블 `01`·공유 URL |
| `/ops/merchants` (정밀) | 역할 지정·승인 대기·연결 삭제 | 슬러그 + 계정 + 역할 | 멤버십 행 + Auth 사용자 (승인 옵션) |
| `/ops/stores` | 기존 매장 모니터링 | — | 「**새 매장 개설**」→ quick-open |

| 단계 | 누가 | 무엇을 | 결과 |
|------|------|--------|------|
| 1 | 운영자 (`/ops` 로그인) | **`/ops/quick-open`** 또는 매장 관리의 「새 매장 개설」 | 계정·승인·샘플 메뉴·QR까지 준비 |
| 2 | 점주 | 완료 화면의 **로그인 링크** + 임시 비밀번호(이메일 모드)로 `/m/login` | 대시보드 진입 (quick-open은 이미 승인됨) |
| 3 | 점주 (owner) | 메뉴·로고·테이블 수정 (샘플이 있으면 바로 시연 가능) | `ChayaMenus` / 설정 갱신 |
| 4 | 손님 | `/t/{슬러그}` 또는 QR 인쇄 | 메뉴판·주문 |

**즉:** 현장 “매장 추가”의 기본은 **`/ops/quick-open`** 입니다. `/ops/merchants` 는 승인·역할·연결 관리용입니다.

## 흐름도 (mermaid)

```mermaid
flowchart LR
  subgraph ops [운영자 /ops]
    Q["/ops/quick-open\n이름 + 연락처"]
    A["/ops/merchants\n슬러그 + 초대"]
    Ap["목록에서 승인\napproved_at"]
  end
  subgraph db [Supabase]
    M[merchant_tenant_members\napproved_at]
    U[auth.users]
    S[tenant_store_settings\ndisplay_name]
    C[ChayaMenus]
    Tbl[tenant_tables]
  end
  subgraph merchant [점주 /m]
    L[/m/login]
    P[/m/access-pending\n승인 대기 안내]
    D[/m/slug/dashboard]
    Men[/m/slug/menus]
  end
  subgraph guest [손님 /t]
    T[/t/slug]
  end
  Q --> U
  Q --> M
  Q --> S
  Q --> C
  Q --> Tbl
  A --> U
  A --> M
  Ap --> M
  L --> M
  M -->|approved_at NULL| P
  M -->|approved_at set| D
  Men --> C
  T --> C
```

## 승인 정책 (앱 동작)

- **`/ops/quick-open`:** 생성 시 `approved_at` 을 바로 채웁니다. 점주는 곧바로 대시보드에 들어갈 수 있습니다.
- **`/ops/merchants` 기본:** 신규 초대 행은 `approved_at` 이 비어 있으면 점주는 `/m/{tenant}/dashboard` 등 테넌트 라우트에 **들어갈 수 없습니다.** 안내는 `/m/access-pending` 입니다.
- **정밀 화면에서 바로 열기:** 목록에서 「승인」을 누르거나, 초대 폼의 **「초대 즉시 접속 허용」** 을 켭니다.
- **기존 데이터:** 마이그레이션 시점에 이미 있던 멤버십 행은 `approved_at = created_at` 으로 소급 채워 **이전과 동일하게** 동작합니다.

## 슬러그 규칙 (앱이 정규화)

- 영문 **소문자**, **숫자**, **하이픈**만 남깁니다.
- 공백은 하이픈으로 바뀝니다.
- 길이 **2~120**자. 한글만 넣으면 글자가 사라져 **오류**가 날 수 있으니, `/ops/merchants` 에서는 **로마자 슬러그**를 쓰는 것을 권장합니다.
- **`/ops/quick-open`:** 슬러그를 비우면 `s-xxxxxx` 형태로 자동 할당합니다. 읽기 쉬운 주소를 원하면 고급란에 로마자 힌트를 넣으세요. 손님·QR에 보이는 **가게 표시명**은 한글 가게 이름으로 `tenant_store_settings.display_name` 에 저장됩니다.

## 운영자가 점주에게 전달할 것 (체크리스트)

### quick-open 직후 (권장)

1. 완료 화면의 **점주 로그인 링크** + 임시 비밀번호(이메일 모드) 또는 휴대폰 번호(SMS 모드)  
2. **손님 메뉴판 URL** · **QR 인쇄** 링크 (같은 화면에서 복사·공유)  
3. 사장님 폰에서 로그인 → 홈 화면에 추가 → 메뉴·QR은 더보기에서 수정

### `/ops/merchants` 로 초대했을 때

1. **손님 메뉴판 URL** — `https://{배포주소}/t/{슬러그}`  
2. **점주 로그인** — `/m/login` + 이메일(또는 SMS)·임시 비밀번호  
3. **승인** — 목록에서 「승인」(또는 초대 시 즉시 허용)  
4. **다음 할 일** — 메뉴가 비어 있으면 **메뉴 관리**에서 입력

`NEXT_PUBLIC_SITE_URL` 이 설정되어 있으면 성공 화면에 **전체 URL**이 표시됩니다.

## 샘플 메뉴 템플릿

`/ops/quick-open` 은 환경 변수 **`OPS_QUICK_OPEN_MENU_TEMPLATE`**(기본 `demo`) 테넌트의 메뉴를 최대 24개까지 복사합니다. 템플릿 매장에 메뉴가 없으면 개설은 성공하지만 **샘플 메뉴 0개**로 표시됩니다. Vercel에 원하는 템플릿 슬러그를 넣고 재배포하세요.

## 다음 구현 우선순위 (파일럿 단계)

**전체 순서:** `docs/CHAYA_PRODUCT_PRIORITY_PILOT.md`

| 우선순위 | 항목 | 비고 |
|----------|------|------|
| **P0** | 비밀번호 찾기·변경, 로그인/로그아웃 안정화 | Ops 없이 점주가 계정 유지 |
| **(순서 2)** | 소비자 방문 데이터 (`store_visit` 설계 등) | 제품 경쟁력 — `docs/CHAYA_EXPERIENCE_DATA.md` |
| ~~P1 직원 초대~~ | **하지 않음** | **1계정·다기기** — `docs/MERCHANT_ACCOUNT_POLICY.md` |
| **P2** | 셀프 가입 | **보류** — 영업·Ops 온보딩이 주류인 동안 |
| **(순서 5)** | 자동 승인·SaaS형 온보딩(점주 셀프) | P2 이후 |

현장 매장 추가는 **`/ops/quick-open`**, 정밀 멤버십은 **`/ops/merchants`**. 셀프 가입은 채널이 커진 뒤 도입해도 됩니다.

## 아직 “자동”이 아닌 부분 (후순위)

- **한글 가게명 → 읽기 쉬운 슬러그 자동 생성** (지금은 힌트 없으면 `s-xxxxxx`)  
- **셀프 서비스 가입** — `CHAYA_PRODUCT_PRIORITY_PILOT.md` **P2 (보류)**

현 단계에서 **설득 현장**에 맞추려면, 위 체크리스트 + `docs/MERCHANT_LIVE_EXECUTION_PLAN.md` 의 리허설 항목을 같이 쓰면 됩니다.

## 루트 `/` 와 바로가기 이름

앱 루트(`/`)는 **손님·점주·운영** 중 고르는 화면입니다. 점주 전용 바로가기는 **`/m/login`에서 추가**하고, 기기 홈 화면에서 **「CHAYA 점주」**처럼 라벨을 구분해 두면 `/` 역할 선택 화면과 헷갈리지 않습니다.

## 세션 만료·`/m/login` 동작

Supabase Auth 세션(액세스 토큰)은 만료되면 갱신 쿠키로 조용히 연장되는 경우가 많습니다. 갱신에 실패하거나 최장 수명을 넘기면 **다음 요청에서 로그인이 풀린 것처럼** `/m/login` 폼이 다시 보일 수 있습니다. 점주는 같은 화면에서 다시 로그인하면 됩니다. **다른 사람에게 기기를 넘길 때**는 반드시 로그아웃(POST `/m/logout`)을 쓰고, 같은 기기에서 계정만 바꿀 때는 **`/m/login?reauth=1`** 로 자동 이동을 끈 뒤 로그인하세요.

## SMS 모드(`NEXT_PUBLIC_MERCHANT_LOGIN_SMS=true`) 빠른 체크

- Vercel에 `true` 설정 후 **재배포**했는지 확인합니다.
- Supabase **Authentication → Providers → Phone** 및 SMS 공급자(Twilio 등)가 연결돼 있는지 확인합니다.
- `invite_phone` 마이그레이션 적용 후 `/ops/quick-open` · `/ops/merchants` 에서 **휴대폰 번호**로만 초대·로그인하는 흐름인지 점주에게 안내합니다.

## 안드로이드 홈화면 바로가기 QA (점주 `/m/login`)

아래는 Chrome(Android) 기준 최소 검증 시나리오입니다.

- [ ] 배포 도메인에서 `/m/login/homescreen-manifest` 열기 → JSON에 `"start_url":"/m/login"` 확인
- [ ] 기존 CHAYA 홈 화면 아이콘 삭제
- [ ] Chrome에서 `/m/login` 진입 후 「홈 화면에 추가」
- [ ] 아이콘 탭 시 `/m/login` 또는 로그인 세션이 있으면 `/m`(또는 `/m/{tenant}/dashboard`)로 이동
- [ ] 로그아웃 후 아이콘 탭 시 로그인 폼이 다시 표시
- [ ] 가게 2개 이상 계정으로 아이콘 탭 시 `/m` 가게 선택 화면 노출
- [ ] Chrome 사이트 데이터 삭제 후 재설치해도 동일 동작 재현

운영 안내 문구(점주 전달용):

- 점주 바로가기는 반드시 **`/m/login` 화면에서** 홈 화면에 추가
- 기존 아이콘이 손님 화면으로 열리면, 기존 아이콘 삭제 후 `/m/login`에서 재설치
