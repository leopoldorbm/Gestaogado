BEGIN;

CREATE OR REPLACE FUNCTION public.is_account_access_active()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT COALESCE(
    (SELECT p.status_acesso = 'ativo' FROM public.profiles AS p WHERE p.id = auth.uid()),
    false
  );
$function$;
REVOKE ALL ON FUNCTION public.is_account_access_active() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_account_access_active() TO authenticated;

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
    NEW.email IS DISTINCT FROM OLD.email
    OR NEW.status_acesso IS DISTINCT FROM OLD.status_acesso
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
    RAISE EXCEPTION 'Somente administradores podem alterar campos protegidos do perfil'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_profile_email_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  UPDATE public.profiles SET email = NEW.email WHERE id = NEW.id;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS sync_profile_email_from_auth ON auth.users;
CREATE TRIGGER sync_profile_email_from_auth
AFTER UPDATE OF email ON auth.users
FOR EACH ROW
WHEN (OLD.email IS DISTINCT FROM NEW.email)
EXECUTE FUNCTION public.sync_profile_email_from_auth();

UPDATE public.profiles
SET data_cadastro = created_at
WHERE created_at IS NOT NULL
  AND data_cadastro IS DISTINCT FROM created_at;
ALTER TABLE public.profiles ALTER COLUMN data_cadastro SET DEFAULT NOW();

DROP POLICY IF EXISTS active_access_required_arc968_button_profiles ON public.arc968_button_profiles;
CREATE POLICY active_access_required_arc968_button_profiles
ON public.arc968_button_profiles AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_arc968_custom_classifications ON public.arc968_custom_classifications;
CREATE POLICY active_access_required_arc968_custom_classifications
ON public.arc968_custom_classifications AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_arc968_session_classifications ON public.arc968_session_classifications;
CREATE POLICY active_access_required_arc968_session_classifications
ON public.arc968_session_classifications AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_areas_internas_pastos ON public.areas_internas_pastos;
CREATE POLICY active_access_required_areas_internas_pastos
ON public.areas_internas_pastos AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_fazendas ON public.fazendas;
CREATE POLICY active_access_required_fazendas
ON public.fazendas AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_gado ON public.gado;
CREATE POLICY active_access_required_gado
ON public.gado AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_lotes ON public.lotes;
CREATE POLICY active_access_required_lotes
ON public.lotes AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_ocupacao_pastos ON public.ocupacao_pastos;
CREATE POLICY active_access_required_ocupacao_pastos
ON public.ocupacao_pastos AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_pastos ON public.pastos;
CREATE POLICY active_access_required_pastos
ON public.pastos AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_pesagens ON public.pesagens;
CREATE POLICY active_access_required_pesagens
ON public.pesagens AS RESTRICTIVE FOR ALL TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_profiles_update ON public.profiles;
CREATE POLICY active_access_required_profiles_update
ON public.profiles AS RESTRICTIVE FOR UPDATE TO authenticated
USING (public.is_account_access_active())
WITH CHECK (public.is_account_access_active());
DROP POLICY IF EXISTS active_access_required_profiles_insert ON public.profiles;
CREATE POLICY active_access_required_profiles_insert
ON public.profiles AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (public.is_account_access_active());

CREATE OR REPLACE FUNCTION public.guard_arc968_profile_activation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.is_active IS DISTINCT FROM OLD.is_active
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND COALESCE(auth.jwt() ->> 'role', '') <> 'service_role' THEN
    RAISE EXCEPTION 'Ative perfis ARC-968 pela operação atômica autorizada'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS guard_arc968_profile_activation ON public.arc968_button_profiles;
CREATE TRIGGER guard_arc968_profile_activation
BEFORE UPDATE ON public.arc968_button_profiles
FOR EACH ROW
EXECUTE FUNCTION public.guard_arc968_profile_activation();

CREATE OR REPLACE FUNCTION public.save_arc968_button_profile(
  p_profile_id uuid,
  p_profile_name text,
  p_gamepad_id text,
  p_mappings jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_profile_id uuid;
  v_profile_name text := btrim(COALESCE(p_profile_name, ''));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação necessária' USING ERRCODE = '28000';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = v_user_id FOR UPDATE;
  IF NOT public.is_account_access_active() THEN
    RAISE EXCEPTION 'A conta não tem acesso ativo' USING ERRCODE = '42501';
  END IF;
  IF v_profile_name = '' OR length(v_profile_name) > 80 THEN
    RAISE EXCEPTION 'Nome de perfil inválido' USING ERRCODE = '22023';
  END IF;
  IF p_gamepad_id IS NOT NULL AND length(p_gamepad_id) > 512 THEN
    RAISE EXCEPTION 'Identificador do gamepad inválido' USING ERRCODE = '22023';
  END IF;
  IF p_mappings IS NULL
     OR jsonb_typeof(p_mappings) IS DISTINCT FROM 'object'
     OR jsonb_object_length(p_mappings) > 16
     OR EXISTS (
       SELECT 1
       FROM jsonb_each(p_mappings) AS mapping(key, value)
       WHERE mapping.key <> ALL (ARRAY[
         'button-0', 'button-1', 'button-2', 'button-3', 'button-4', 'button-5',
         'button-6', 'button-7', 'button-8', 'button-9', 'button-10', 'button-11',
         'dpad-up', 'dpad-down', 'dpad-left', 'dpad-right'
       ])
       OR jsonb_typeof(mapping.value) IS DISTINCT FROM 'string'
       OR length(mapping.value #>> '{}') > 120
     ) THEN
    RAISE EXCEPTION 'Mapeamentos ARC-968 inválidos' USING ERRCODE = '22023';
  END IF;

  IF p_profile_id IS NOT NULL THEN
    SELECT id INTO v_profile_id
    FROM public.arc968_button_profiles
    WHERE id = p_profile_id AND user_id = v_user_id
    FOR UPDATE;
    IF v_profile_id IS NULL THEN
      RAISE EXCEPTION 'Perfil ARC-968 não encontrado' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    INSERT INTO public.arc968_button_profiles (user_id, profile_name, gamepad_id, mappings, is_active)
    VALUES (v_user_id, v_profile_name, p_gamepad_id, p_mappings, false)
    RETURNING id INTO v_profile_id;
  END IF;

  UPDATE public.arc968_button_profiles
  SET is_active = false, updated_at = NOW()
  WHERE user_id = v_user_id;

  UPDATE public.arc968_button_profiles
  SET profile_name = v_profile_name,
      gamepad_id = p_gamepad_id,
      mappings = p_mappings,
      is_active = true,
      updated_at = NOW()
  WHERE id = v_profile_id AND user_id = v_user_id;

  RETURN v_profile_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.save_arc968_button_profile(uuid, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_arc968_button_profile(uuid, text, text, jsonb) TO authenticated;

COMMIT;
