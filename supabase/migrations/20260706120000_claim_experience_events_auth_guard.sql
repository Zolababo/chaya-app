-- H1: claim_experience_events_for_user — caller must match auth.uid()
CREATE OR REPLACE FUNCTION public.claim_experience_events_for_user(
  p_guest_session_id text,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN;
  END IF;

  IF length(trim(coalesce(p_guest_session_id, ''))) < 8 OR p_user_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.consumer_experience_events
  SET user_id = p_user_id
  WHERE guest_session_id = trim(p_guest_session_id)
    AND user_id IS NULL;
END;
$$;

COMMENT ON FUNCTION public.claim_experience_events_for_user(text, uuid) IS
  '비회원 경험 이벤트를 로그인 사용자에게 귀속. p_user_id는 auth.uid()와 일치해야 함.';
