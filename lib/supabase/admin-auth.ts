import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js"
import { createClient as createSessionClient } from "@/lib/supabase/server"
import { getSupabasePublicConfig } from "@/lib/supabase/config"
import { hasAdminRole } from "@/lib/supabase/admin-authorization"

type AdminContextResult =
  | { ok: true; adminClient: SupabaseClient }
  | { ok: false; status: 401 | 403 | 503; message: string }

export async function requireAdminContext(): Promise<AdminContextResult> {
  let sessionClient
  try {
    sessionClient = await createSessionClient()
  } catch {
    return { ok: false, status: 503, message: "Autenticação indisponível" }
  }

  const { data, error } = await sessionClient.auth.getUser()
  if (error || !data.user) {
    return { ok: false, status: 401, message: "Autenticação necessária" }
  }

  if (!hasAdminRole(data.user.app_metadata)) {
    return { ok: false, status: 403, message: "Acesso administrativo necessário" }
  }

  const { data: profile, error: profileError } = await sessionClient
    .from("profiles")
    .select("status_acesso")
    .eq("id", data.user.id)
    .maybeSingle()

  if (profileError) {
    return { ok: false, status: 503, message: "Não foi possível verificar o acesso administrativo" }
  }
  if (profile?.status_acesso !== "ativo") {
    return { ok: false, status: 403, message: "A conta não tem acesso ativo" }
  }

  const config = getSupabasePublicConfig()
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!config || !secretKey) {
    return { ok: false, status: 503, message: "Serviço administrativo indisponível" }
  }

  const adminClient = createSupabaseClient(config.url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  return { ok: true, adminClient }
}
