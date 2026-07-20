-- 주방 ESC/POS 출력: 브리지 디바이스 · 출력 잡 · 페어링 코드
-- 주문(orders)과 분리 — 출력 실패해도 주문은 유지.

ALTER TABLE public.tenant_store_settings
  ADD COLUMN IF NOT EXISTS kitchen_print_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.tenant_store_settings.kitchen_print_enabled IS
  'true면 손님 주문 생성 시 kitchen_print_jobs 를 큐에 넣음. 브리지 1회 설치 전제.';

CREATE TABLE public.kitchen_print_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug text NOT NULL,
  name text NOT NULL DEFAULT '주방 프린터',
  device_token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked')),
  last_seen_at timestamptz,
  printer_target jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kitchen_print_devices_token_hash_unique UNIQUE (device_token_hash)
);

CREATE INDEX kitchen_print_devices_tenant_status_idx
  ON public.kitchen_print_devices (tenant_slug, status);

COMMENT ON TABLE public.kitchen_print_devices IS
  '매장 주방 프린트 브리지. device_token 원문은 저장하지 않고 SHA-256 해시만 보관.';

CREATE TABLE public.kitchen_print_pairing_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kitchen_print_pairing_codes_code_hash_unique UNIQUE (code_hash)
);

CREATE INDEX kitchen_print_pairing_codes_tenant_idx
  ON public.kitchen_print_pairing_codes (tenant_slug, expires_at DESC);

COMMENT ON TABLE public.kitchen_print_pairing_codes IS
  '점주 페어링 일회용 코드(해시). TTL 내 1회 소비.';

CREATE TABLE public.kitchen_print_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_slug text NOT NULL,
  order_id uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.kitchen_print_devices (id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'order_created'
    CHECK (kind IN ('order_created', 'reprint')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'printing', 'done', 'failed')),
  attempt_count int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 5,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  claimed_at timestamptz,
  claimed_by_device_id uuid REFERENCES public.kitchen_print_devices (id) ON DELETE SET NULL,
  finished_at timestamptz,
  error_code text,
  error_detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX kitchen_print_jobs_poll_idx
  ON public.kitchen_print_jobs (tenant_slug, status, created_at ASC);

CREATE INDEX kitchen_print_jobs_order_idx
  ON public.kitchen_print_jobs (order_id, created_at DESC);

COMMENT ON TABLE public.kitchen_print_jobs IS
  '주방 출력 큐. payload 는 구조화 JSON; ESC/POS 인코딩은 브리지 책임.';

ALTER TABLE public.kitchen_print_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_print_pairing_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kitchen_print_jobs ENABLE ROW LEVEL SECURITY;

-- 점주(승인 멤버) 읽기만. 쓰기는 service role(브리지 API·서버 액션).
CREATE POLICY "kitchen_print_devices_select_member"
  ON public.kitchen_print_devices
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.merchant_tenant_members m
      WHERE m.user_id = auth.uid()
        AND m.tenant_slug = kitchen_print_devices.tenant_slug
        AND m.approved_at IS NOT NULL
    )
  );

CREATE POLICY "kitchen_print_jobs_select_member"
  ON public.kitchen_print_jobs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.merchant_tenant_members m
      WHERE m.user_id = auth.uid()
        AND m.tenant_slug = kitchen_print_jobs.tenant_slug
        AND m.approved_at IS NOT NULL
    )
  );

-- pairing_codes: 점주에게도 해시만 보이므로 SELECT 정책 없음(서버만).
