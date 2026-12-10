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

export type CoordinateAxis = "latitude" | "longitude"
export type CoordinateFormat = "decimal" | "dms"

export type ParsedCoordinate =
  | { ok: true; value: number; format: CoordinateFormat }
  | { ok: false }

export function parseCoordinate(value: string, axis: CoordinateAxis): ParsedCoordinate {
  const input = value.trim().toUpperCase()
  if (!input) return { ok: false }

  const dmsInput = /[°º'′’"″”NSEW]/.test(input) || /^[-+]?\d+(?:[.,]\d+)?\s+\d+(?:[.,]\d+)?(?:\s+\d+(?:[.,]\d+)?)?$/.test(input)
  const limit = axis === "latitude" ? 90 : 180

  if (!dmsInput) {
    const decimal = Number(input.replace(",", "."))
    return Number.isFinite(decimal) && Math.abs(decimal) <= limit
      ? { ok: true, value: decimal, format: "decimal" }
      : { ok: false }
  }

  const match = input.match(
    /^([+-]?\d+(?:[.,]\d+)?)\s*(?:°|º|D)?\s*(\d+(?:[.,]\d+)?)?\s*(?:['′’]|M)?\s*(\d+(?:[.,]\d+)?)?\s*(?:["″”])?\s*([NSEW])?$/,
  )
  if (!match) return { ok: false }

  const [, degreesText, minutesText, secondsText, hemisphere] = match
  const degrees = Number(degreesText.replace(",", "."))
  const minutes = minutesText ? Number(minutesText.replace(",", ".")) : 0
  const seconds = secondsText ? Number(secondsText.replace(",", ".")) : 0
  const isLatitudeHemisphere = hemisphere === "N" || hemisphere === "S"
  const isLongitudeHemisphere = hemisphere === "E" || hemisphere === "W"
  const hasExplicitSign = degreesText.startsWith("-") || degreesText.startsWith("+")
  const explicitNegative = degreesText.startsWith("-")

  if (
    !Number.isFinite(degrees) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds) ||
    minutes < 0 || minutes >= 60 ||
    seconds < 0 || seconds >= 60 ||
    (hemisphere && axis === "latitude" && !isLatitudeHemisphere) ||
    (hemisphere && axis === "longitude" && !isLongitudeHemisphere) ||
    (hasExplicitSign && hemisphere && explicitNegative !== (hemisphere === "S" || hemisphere === "W"))
  ) {
    return { ok: false }
  }

  const absoluteDegrees = Math.abs(degrees) + minutes / 60 + seconds / 3600
  if (absoluteDegrees > limit || (absoluteDegrees === limit && (minutes > 0 || seconds > 0))) {
    return { ok: false }
  }

  const negative = hemisphere ? hemisphere === "S" || hemisphere === "W" : explicitNegative
  return {
    ok: true,
    value: (negative ? -1 : 1) * absoluteDegrees,
    format: "dms",
  }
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

  const parsedLatitude = hasLatitude ? parseCoordinate(latitudeText, "latitude") : null
  const parsedLongitude = hasLongitude ? parseCoordinate(longitudeText, "longitude") : null

  if (hasLatitude && (!parsedLatitude?.ok || !parsedLongitude?.ok)) {
    return {
      ok: false,
      error: "Confira as coordenadas. Use graus decimais ou graus, minutos e segundos dentro dos limites de latitude e longitude.",
    }
  }

  const latitude = parsedLatitude?.ok ? parsedLatitude.value : null
  const longitude = parsedLongitude?.ok ? parsedLongitude.value : null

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
