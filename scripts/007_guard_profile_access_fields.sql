CREATE OR REPLACE FUNCTION public.guard_profile_access_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  caller_role text := COALESCE(auth.jwt() ->> 'role', '');
  caller_is_admin boolean :=
    COALESCE(auth.jwt() -> 'app_metadata' ->> 'is_admin', 'false') = 'true'
    OR COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
BEGIN
  IF (
    NEW.status_acesso IS DISTINCT FROM OLD.status_acesso
    OR NEW.tipo_acesso IS DISTINCT FROM OLD.tipo_acesso
    OR NEW.data_expiracao_acesso IS DISTINCT FROM OLD.data_expiracao_acesso
    OR NEW.dias_acesso_restantes IS DISTINCT FROM OLD.dias_acesso_restantes
    OR NEW.ultimo_acesso IS DISTINCT FROM OLD.ultimo_acesso
    OR NEW.data_cadastro IS DISTINCT FROM OLD.data_cadastro
    OR NEW.motivo_suspensao IS DISTINCT FROM OLD.motivo_suspensao
  )
  AND current_user NOT IN ('postgres', 'supabase_admin')
  AND caller_role <> 'service_role'
  AND NOT caller_is_admin THEN
    RAISE EXCEPTION 'Somente administradores podem alterar campos de acesso'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS guard_profile_access_fields ON public.profiles;
CREATE TRIGGER guard_profile_access_fields
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.guard_profile_access_fields();
