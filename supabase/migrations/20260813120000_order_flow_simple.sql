-- 점주 주문 큐 「심플 모드」— 매장 공유(기기 localStorage 아님)
ALTER TABLE public.tenant_store_settings
  ADD COLUMN IF NOT EXISTS order_flow_simple boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.tenant_store_settings.order_flow_simple IS
  'true면 주문 카드 주 버튼 라벨을 「다음 단계」로 단순화. DB status 단계는 유지. 고정 카운터 화면용.';
