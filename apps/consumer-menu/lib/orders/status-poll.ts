/** 주문 목록·상세·손님 화면의 기본 자동 상태 갱신 간격(ms) */
export const ORDER_STATUS_POLL_MS = 22_000;

/**
 * 점주 라이브 summary 폴링 — 포그라운드.
 * 프린터 자동 출력·카운터 체감 지연을 줄이기 위해 22s보다 짧게.
 */
export const MERCHANT_LIVE_POLL_FOREGROUND_MS = 10_000;

/** 점주 라이브 summary — 백그라운드(탭 숨김). 서버 부하 완화 */
export const MERCHANT_LIVE_POLL_BACKGROUND_MS = ORDER_STATUS_POLL_MS;

/** 점주 Realtime 미사용 시 보조 폴링 상한(레거시 호환) */
export const MERCHANT_FALLBACK_POLL_MS = 90_000;
