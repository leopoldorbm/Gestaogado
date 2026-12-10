export function hasAdminRole(metadata?: Record<string, unknown> | null) {
  return metadata?.is_admin === true || metadata?.role === "admin"
}
