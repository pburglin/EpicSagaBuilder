-- Hotfix: resolve 42702 ambiguous column reference "user_id" in calculate_user_karma(user_id uuid).
-- Preserves exact parameter signature, integer return type, SECURITY DEFINER, and adds fixed search_path.

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.calculate_user_karma(user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  total_karma integer;
BEGIN
  SELECT COALESCE(SUM(c.karma_points), 0)::integer
  INTO total_karma
  FROM public.characters c
  WHERE c.user_id = $1;

  RETURN total_karma;
END;
$$;

-- Smoke check
SELECT count(public.calculate_user_karma(id)) AS karma_checked_users
FROM public.users;

COMMIT;
