import { NextResponse } from "next/server"
import { requireAdminContext } from "@/lib/supabase/admin-auth"
import { hasAdminRole } from "@/lib/supabase/admin-authorization"

const ACCESS_STATUSES = ["ativo", "suspenso", "cancelado", "pendente"] as const
const ACCESS_TYPES = ["ilimitado", "por_prazo", "por_dias"] as const
const EDITABLE_PROFILE_FIELDS = new Set([
  "nome",
  "email",
  "status_acesso",
  "tipo_acesso",
  "data_expiracao_acesso",
  "dias_acesso_restantes",
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validateProfileUpdate(value: unknown) {
  if (!isRecord(value)) return null

  const { userId, ...fields } = value
  if (typeof userId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return null
  }
  if (Object.keys(fields).length === 0 || Object.keys(fields).some((field) => !EDITABLE_PROFILE_FIELDS.has(field))) {
    return null
  }

  const updateData: Record<string, string | number | null> = {}

  if ("nome" in fields) {
    if (fields.nome !== null && (typeof fields.nome !== "string" || fields.nome.length > 160)) return null
    updateData.nome = fields.nome as string | null
  }
  if ("email" in fields) {
    if (typeof fields.email !== "string" || fields.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) return null
    updateData.email = fields.email
  }
  if ("status_acesso" in fields) {
    if (typeof fields.status_acesso !== "string" || !ACCESS_STATUSES.includes(fields.status_acesso as (typeof ACCESS_STATUSES)[number])) return null
    updateData.status_acesso = fields.status_acesso
  }
  if ("tipo_acesso" in fields) {
    if (typeof fields.tipo_acesso !== "string" || !ACCESS_TYPES.includes(fields.tipo_acesso as (typeof ACCESS_TYPES)[number])) return null
    updateData.tipo_acesso = fields.tipo_acesso
  }
  if ("data_expiracao_acesso" in fields) {
    if (fields.data_expiracao_acesso !== null && (typeof fields.data_expiracao_acesso !== "string" || !isDateOnly(fields.data_expiracao_acesso))) return null
    updateData.data_expiracao_acesso = fields.data_expiracao_acesso as string | null
  }
  if ("dias_acesso_restantes" in fields) {
    const days = fields.dias_acesso_restantes
    if (days !== null && (typeof days !== "number" || !Number.isInteger(days) || days < 0 || days > 36500)) return null
    updateData.dias_acesso_restantes = days as number | null
  }

  return { userId, updateData }
}

function authorizationError(status: 401 | 403 | 503, message: string) {
  return NextResponse.json({ error: message }, { status })
}

export async function GET() {
  const context = await requireAdminContext()
  if (!context.ok) return authorizationError(context.status, context.message)

  try {
    const { data: profiles, error: profilesError } = await context.adminClient
      .from("profiles")
      .select("id, email, nome, created_at, status_acesso, tipo_acesso, data_expiracao_acesso, dias_acesso_restantes, ultimo_acesso")
      .order("created_at", { ascending: false })

    if (profilesError) {
      console.error("[v0] Admin API - Error loading profiles:", profilesError)
      return NextResponse.json({ error: "Não foi possível carregar os usuários" }, { status: 500 })
    }

    const { data: authData, error: authError } = await context.adminClient.auth.admin.listUsers()
    if (authError) {
      console.error("[v0] Admin API - Error loading auth users:", authError)
      return NextResponse.json({ error: "Não foi possível carregar os usuários" }, { status: 500 })
    }

    const authUsersMap = new Map<string, { email: string; isAdmin: boolean }>()
    for (const user of authData.users) {
      authUsersMap.set(user.id, {
        email: user.email || "",
        isAdmin: hasAdminRole(user.app_metadata),
      })
    }

    const users = (profiles || []).map((profile) => {
      const authUser = authUsersMap.get(profile.id)
      return {
        id: profile.id,
        email: profile.email || authUser?.email || `user_${profile.id.slice(0, 8)}@unknown.com`,
        nome: profile.nome,
        created_at: profile.created_at,
        status_acesso: profile.status_acesso || "ativo",
        tipo_acesso: profile.tipo_acesso || "ilimitado",
        data_expiracao_acesso: profile.data_expiracao_acesso,
        dias_acesso_restantes: profile.dias_acesso_restantes,
        ultimo_acesso: profile.ultimo_acesso,
        is_admin: authUser?.isAdmin || false,
      }
    })

    return NextResponse.json({ users }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) {
    console.error("[v0] Admin API - Unexpected error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const context = await requireAdminContext()
  if (!context.ok) return authorizationError(context.status, context.message)

  const requestOrigin = request.headers.get("origin")
  if (!requestOrigin || requestOrigin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origem da requisição inválida" }, { status: 403 })
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ error: "Tipo de conteúdo inválido" }, { status: 415 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Corpo da requisição inválido" }, { status: 400 })
  }

  const validated = validateProfileUpdate(body)
  if (!validated) return NextResponse.json({ error: "Dados de atualização inválidos" }, { status: 400 })

  try {
    const { error } = await context.adminClient
      .from("profiles")
      .update(validated.updateData)
      .eq("id", validated.userId)

    if (error) {
      console.error("[v0] Admin API - Error updating profile:", error)
      return NextResponse.json({ error: "Não foi possível atualizar o usuário" }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[v0] Admin API - Unexpected error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
