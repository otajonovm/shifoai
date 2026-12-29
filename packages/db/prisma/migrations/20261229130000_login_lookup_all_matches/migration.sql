-- Email and phone are unique only within a clinic. Login must see every match
-- so a shared identifier cannot open the wrong clinic by LIMIT 1.

DROP FUNCTION IF EXISTS auth_lookup_user_for_login(text);

CREATE FUNCTION auth_lookup_user_for_login(p_identifier text)
RETURNS TABLE (
  id text,
  clinic_id text,
  clinic_slug text,
  password_hash text,
  role clinic_role,
  is_active boolean,
  full_name text,
  email text,
  phone_e164 text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id,
    u.clinic_id,
    c.slug,
    u.password_hash,
    u.role,
    u.is_active,
    u.full_name,
    u.email,
    u.phone_e164
  FROM users u
  JOIN clinics c ON c.id = u.clinic_id
  WHERE lower(u.email) = lower(p_identifier)
     OR u.phone_e164 = p_identifier;
$$;

REVOKE ALL ON FUNCTION auth_lookup_user_for_login(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_lookup_user_for_login(text) TO shifo_app;
