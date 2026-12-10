export type CoordinatePair = [latitude: number, longitude: number]
export type CoordinateSearchResult = CoordinatePair | "invalid-range" | null

function parseNumber(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
      ? Number(value.trim().replace(",", "."))
      : Number.NaN

  return Number.isFinite(parsed) ? parsed : null
}

function makeCoordinatePair(latitudeValue: unknown, longitudeValue: unknown): CoordinateSearchResult {
  const latitude = parseNumber(latitudeValue)
  const longitude = parseNumber(longitudeValue)
  if (latitude === null || longitude === null) return null
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return "invalid-range"
  }

  return [latitude, longitude]
}

function parseGeoJsonPoint(value: string): CoordinateSearchResult {
  try {
    const parsed: unknown = JSON.parse(value)
    if (Array.isArray(parsed) && parsed.length === 2) {
      return makeCoordinatePair(parsed[1], parsed[0])
    }

    if (!parsed || typeof parsed !== "object") return null
    const record = parsed as Record<string, unknown>
    const point = record.type === "Feature" ? record.geometry : parsed
    if (!point || typeof point !== "object") return null

    const pointRecord = point as Record<string, unknown>
    if (pointRecord.type === "Point" && Array.isArray(pointRecord.coordinates)) {
      return makeCoordinatePair(pointRecord.coordinates[1], pointRecord.coordinates[0])
    }
    if ("latitude" in pointRecord && "longitude" in pointRecord) {
      return makeCoordinatePair(pointRecord.latitude, pointRecord.longitude)
    }
  } catch {
    return null
  }

  return null
}

export function parseCoordinateSearch(value: string): CoordinateSearchResult {
  const input = value.trim()
  if (!input) return null

  if (input.startsWith("[") || input.startsWith("{")) {
    const point = parseGeoJsonPoint(input)
    if (point !== null) return point
  }

  const wktPoint = input.match(/^POINT\s*\(\s*([+-]?\d+(?:[.,]\d+)?)\s+([+-]?\d+(?:[.,]\d+)?)\s*\)$/i)
  if (wktPoint) return makeCoordinatePair(wktPoint[2], wktPoint[1])

  if (input.includes(";")) {
    const parts = input.split(";").map((part) => part.trim())
    return parts.length === 2 ? makeCoordinatePair(parts[0], parts[1]) : null
  }

  if (/\s/.test(input)) {
    const parts = input.split(/[\s,]+/).filter(Boolean)
    if (parts.length === 2) return makeCoordinatePair(parts[0], parts[1])
    if (parts.length === 4) {
      return makeCoordinatePair(`${parts[0]},${parts[1]}`, `${parts[2]},${parts[3]}`)
    }
    return null
  }

  const parts = input.split(",").map((part) => part.trim())
  if (parts.length === 2) return makeCoordinatePair(parts[0], parts[1])
  if (parts.length === 4) {
    return makeCoordinatePair(`${parts[0]},${parts[1]}`, `${parts[2]},${parts[3]}`)
  }

  return null
}

export function normalizeCoordinateRing(value: unknown): CoordinatePair[] | null {
  let input = value
  if (typeof input === "string") {
    try {
      input = JSON.parse(input)
    } catch {
      return null
    }
  }

  let isGeoJson = false
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const record = input as Record<string, unknown>
    if (record.type === "Feature") input = record.geometry
    if (input && typeof input === "object" && !Array.isArray(input)) {
      const geometry = input as Record<string, unknown>
      if (geometry.type === "Polygon" && Array.isArray(geometry.coordinates)) {
        input = geometry.coordinates[0]
        isGeoJson = true
      } else if (geometry.type === "MultiPolygon" && Array.isArray(geometry.coordinates)) {
        input = (geometry.coordinates[0] as unknown[] | undefined)?.[0]
        isGeoJson = true
      } else if (Array.isArray(geometry.coordinates)) {
        input = geometry.coordinates
        isGeoJson = true
      }
    }
  }

  if (!Array.isArray(input)) return null
  const coordinates: CoordinatePair[] = []

  for (const point of input) {
    let latitudeValue: unknown
    let longitudeValue: unknown

    if (Array.isArray(point) && point.length >= 2) {
      longitudeValue = point[0]
      latitudeValue = point[1]
      if (!isGeoJson) [latitudeValue, longitudeValue] = [point[0], point[1]]
    } else if (point && typeof point === "object") {
      const record = point as Record<string, unknown>
      latitudeValue = record.latitude ?? record.lat
      longitudeValue = record.longitude ?? record.lng ?? record.lon
    } else {
      return null
    }

    const pair = makeCoordinatePair(latitudeValue, longitudeValue)
    if (!pair || pair === "invalid-range") return null
    coordinates.push(pair)
  }

  return coordinates.length >= 3 ? coordinates : null
}
