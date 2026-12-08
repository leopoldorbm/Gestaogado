export interface FarmLocationFormValue {
  cidade: string
  estado: string
  fora_do_brasil: boolean
  latitude: string
  longitude: string
}

export interface FarmLocationRecord {
  cidade: string | null
  estado: string | null
  fora_do_brasil: boolean
  latitude: number | null
  longitude: number | null
}

export function hasValidCoordinates(latitude: unknown, longitude: unknown): boolean {
  if (
    latitude === null ||
    latitude === undefined ||
    longitude === null ||
    longitude === undefined ||
    String(latitude).trim() === "" ||
    String(longitude).trim() === ""
  ) {
    return false
  }

  const lat = Number(latitude)
  const lng = Number(longitude)

  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

export function normalizeFarmLocation(
  value: FarmLocationFormValue,
): { ok: true; data: FarmLocationRecord } | { ok: false; error: string } {
  const latitudeText = value.latitude.trim()
  const longitudeText = value.longitude.trim()
  const hasLatitude = latitudeText.length > 0
  const hasLongitude = longitudeText.length > 0

  if (hasLatitude !== hasLongitude) {
    return { ok: false, error: "Informe latitude e longitude juntas." }
  }

  if (value.fora_do_brasil && !hasLatitude) {
    return { ok: false, error: "Informe as coordenadas da fazenda fora do Brasil." }
  }

  const latitude = hasLatitude ? Number(latitudeText) : null
  const longitude = hasLongitude ? Number(longitudeText) : null

  if (
    latitude !== null &&
    longitude !== null &&
    !hasValidCoordinates(latitude, longitude)
  ) {
    return { ok: false, error: "Use latitude entre -90 e 90 e longitude entre -180 e 180." }
  }

  const cidade = value.cidade.trim()
  const estado = value.estado.trim().toUpperCase()

  if (!value.fora_do_brasil && Boolean(cidade) !== Boolean(estado)) {
    return { ok: false, error: "Selecione cidade e estado juntos." }
  }

  return {
    ok: true,
    data: {
      cidade: value.fora_do_brasil || !cidade ? null : cidade,
      estado: value.fora_do_brasil || !estado ? null : estado,
      fora_do_brasil: value.fora_do_brasil,
      latitude,
      longitude,
    },
  }
}
