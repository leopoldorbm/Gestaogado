function normalizePublicValue(value: string | undefined) {
  if (!value) return undefined

  const trimmed = value.trim()
  if (trimmed.startsWith("$'") && trimmed.endsWith("'")) {
    return trimmed
      .slice(2, -1)
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t")
      .trim()
  }

  return trimmed
}

export function getSupabasePublicConfig() {
  const url =
    normalizePublicValue(process.env.SUPABASE_URL) ||
    normalizePublicValue(process.env.NEXT_PUBLIC_SUPABASE_URL)
  const key =
    normalizePublicValue(process.env.SUPABASE_PUBLISHABLE_KEY) ||
    normalizePublicValue(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    normalizePublicValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)

  if (!url || !key) return null

  return { url, key }
}

export function requireSupabasePublicConfig() {
  const config = getSupabasePublicConfig()

  if (!config) {
    throw new Error(
      "Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.",
    )
  }

  return config
}
