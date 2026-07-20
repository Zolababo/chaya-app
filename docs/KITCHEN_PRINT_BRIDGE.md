# CHAYA 주방 프린터 브리지 (ESC/POS)

점주 PC에 **1회 설치·상주**하는 Node 프로그램입니다.  
브라우저가 LAN 프린터에 직접 붙지 않고, 이 브리지가 CHAYA 서버 큐를 폴링해 `IP:9100`으로 raw ESC/POS를 보냅니다.

## 전제

1. Supabase에 `supabase/migrations/20260720120000_kitchen_print_jobs.sql` 적용
2. 점주 앱 → **더보기 → 주방 프린터**에서 **자동 출력 켜기**
3. 같은 화면에서 **페어링 코드 발급**
4. 감열 프린터가 매장 LAN에 있고 **9100** (또는 설정 포트) raw 수신

## 설치·실행 (매장 PC)

```bash
cd apps/kitchen-print-bridge
node src/cli.mjs pair      # 코드 + 프린터 IP
node src/cli.mjs test-print
node src/cli.mjs run       # 끄지 말고 실행 (시작 프로그램 등록 권장)
```

설정 파일: `~/.chaya-kitchen-bridge/config.json` (Windows: `%USERPROFILE%\.chaya-kitchen-bridge\`)

환경 변수(선택): `CHAYA_BRIDGE_BASE_URL` — 기본 `https://chaya-app.vercel.app`

## API (서버)

| 경로 | 설명 |
|------|------|
| `POST /api/bridge/pair` | `{ code }` → `device_token` |
| `POST /api/bridge/heartbeat` | Bearer 토큰 |
| `POST /api/bridge/jobs/claim` | 잡 가져가기 |
| `POST /api/bridge/jobs/:id/ack` | `{ ok: true\|false }` |

## 동작

- 손님 주문 생성 시 `kitchen_print_enabled` 이면 `kitchen_print_jobs` queued
- 브리지가 claim → ESC/POS 인코딩 → TCP 출력 → ack
- 주문 큐의 **주방 다시 출력** = 새 job (`reprint`)

## 안정성

- 출력 실패해도 **주문은 유지**
- claim lease 60초 후 재큐
- 최대 5회 재시도 후 `failed`
- 브리지 종료 시 점주 화면에 연결 끊김(last_seen)
