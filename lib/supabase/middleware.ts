import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { getSupabasePublicConfig } from "./config"

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseConfig = getSupabasePublicConfig()

  if (!supabaseConfig) {
    return NextResponse.json({ error: "Supabase não está configurado" }, { status: 503 })
  }

  // With Fluid compute, don't put this client in a global environment
  // variable. Always create a new one on each request.
  const supabase = createServerClient(supabaseConfig.url, supabaseConfig.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({
          request,
        })
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
      },
    },
  })

  // Do not run code between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  let user = null
  try {
    // IMPORTANT: If you remove getUser() and you use server-side rendering
    // with the Supabase client, your users may be randomly logged out.
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser()
    user = authUser
  } catch {
    return NextResponse.json({ error: "Autenticação temporariamente indisponível" }, { status: 503 })
  }

  const pathname = request.nextUrl.pathname
  const isAdminPage = pathname.startsWith("/admin-panel-x7k9m")
  const isApplicationPath =
    isAdminPage ||
    [
      "/comunicacao",
      "/dashboard",
      "/gado",
      "/relatorios",
      "/alertas",
      "/curral",
      "/consulta-balanca",
      "/mapeamento",
      "/configuracoes",
      "/importar",
      "/exportar",
      "/propriedades",
    ].some((path) => pathname.startsWith(path))

  if (isApplicationPath && !user) {
    const url = request.nextUrl.clone()
    url.pathname = "/auth/login"
    return NextResponse.redirect(url)
  }

  if (isAdminPage && user && user.app_metadata?.is_admin !== true && user.app_metadata?.role !== "admin") {
    const url = request.nextUrl.clone()
    url.pathname = "/dashboard"
    return NextResponse.redirect(url)
  }

  const isAccessMessage =
    request.nextUrl.pathname === "/auth/login" &&
    ["access", "access-check"].includes(request.nextUrl.searchParams.get("reason") ?? "")

  if (user && isApplicationPath) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("status_acesso")
      .eq("id", user.id)
      .maybeSingle()

    if (profileError || profile?.status_acesso !== "ativo") {
      const url = request.nextUrl.clone()
      url.pathname = "/auth/login"
      url.searchParams.set("reason", profileError ? "access-check" : "access")
      return NextResponse.redirect(url)
    }
  }

  if (
    user &&
    !isAccessMessage &&
    (request.nextUrl.pathname.startsWith("/auth") || request.nextUrl.pathname === "/")
  ) {
    const url = request.nextUrl.clone()
    url.pathname = "/dashboard"
    return NextResponse.redirect(url)
  }

  // IMPORTANT: You *must* return the supabaseResponse object as it is.
  return supabaseResponse
}
