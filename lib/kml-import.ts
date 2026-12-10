import JSZip from "jszip"

export interface ParsedKmlPasture {
  id: string
  name: string
  coordinates: number[][]
  areaHectares: number
  sourceFile: string
}

const MAX_SOURCE_FILE_BYTES = 15 * 1024 * 1024
const MAX_KML_BYTES = 8 * 1024 * 1024
const MAX_FEATURES = 60
const MAX_VERTICES_PER_POLYGON = 5000
const EARTH_RADIUS_METERS = 6_378_137

type StreamableZipEntry = JSZip.JSZipObject & {
  internalStream: (type: "uint8array") => JSZip.JSZipStreamHelper<Uint8Array>
}

function readZipEntryWithLimit(entry: JSZip.JSZipObject): Promise<string> {
  return new Promise((resolve, reject) => {
    const stream = (entry as StreamableZipEntry).internalStream("uint8array")
    const chunks: Uint8Array[] = []
    let totalBytes = 0
    let finished = false

    const fail = (error: Error) => {
      if (finished) return
      finished = true
      stream.pause()
      reject(error)
    }

    stream
      .on("data", (chunk) => {
        totalBytes += chunk.byteLength
        if (totalBytes > MAX_KML_BYTES) {
          fail(new Error("O KML dentro do KMZ excede o limite de 8 MB."))
          return
        }
        chunks.push(chunk)
      })
      .on("error", (error) => fail(error))
      .on("end", () => {
        if (finished) return
        finished = true
        const bytes = new Uint8Array(totalBytes)
        let offset = 0
        for (const chunk of chunks) {
          bytes.set(chunk, offset)
          offset += chunk.byteLength
        }
        try {
          resolve(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
        } catch {
          reject(new Error("O KML do arquivo KMZ não está codificado em UTF-8 válido."))
        }
      })
      .resume()
  })
}

async function readKmlFile(file: File): Promise<string> {
  const extension = file.name.split(".").pop()?.toLowerCase()
  if (extension !== "kml" && extension !== "kmz") {
    throw new Error(`O arquivo “${file.name}” não é KML nem KMZ.`)
  }
  if (file.size > MAX_SOURCE_FILE_BYTES) {
    throw new Error(`O arquivo “${file.name}” excede o limite de 15 MB.`)
  }

  if (extension === "kml") {
    if (file.size > MAX_KML_BYTES) {
      throw new Error(`O arquivo “${file.name}” excede o limite de 8 MB.`)
    }
    return file.text()
  }

  let archive: JSZip
  try {
    archive = await JSZip.loadAsync(await file.arrayBuffer(), { createFolders: false })
  } catch {
    throw new Error(`Não foi possível abrir o arquivo KMZ “${file.name}”.`)
  }

  const kmlEntries = Object.values(archive.files).filter(
    (entry) => !entry.dir && entry.name.toLowerCase().endsWith(".kml"),
  )
  const entry =
    kmlEntries.find((candidate) => candidate.name.toLowerCase().split("/").pop() === "doc.kml") ??
    kmlEntries[0]

  if (!entry) {
    throw new Error(`O arquivo KMZ “${file.name}” não contém um arquivo KML.`)
  }

  try {
    return await readZipEntryWithLimit(entry)
  } catch (error) {
    if (error instanceof Error && error.message.includes("limite de 8 MB")) throw error
    throw new Error(`Não foi possível descompactar o KML de “${file.name}”.`)
  }
}

function descendants(element: Element, localName: string): Element[] {
  return Array.from(element.getElementsByTagName("*")).filter(
    (child) => child.localName.toLowerCase() === localName.toLowerCase(),
  )
}

function directChildText(element: Element, localName: string): string | null {
  const child = Array.from(element.children).find(
    (candidate) => candidate.localName.toLowerCase() === localName.toLowerCase(),
  )
  return child?.textContent?.trim() || null
}

function calculateAreaHectares(coordinates: number[][]): number {
  let sum = 0
  for (let index = 0; index < coordinates.length; index += 1) {
    const current = coordinates[index]
    const next = coordinates[(index + 1) % coordinates.length]
    const currentLatitude = (current[0] * Math.PI) / 180
    const nextLatitude = (next[0] * Math.PI) / 180
    const longitudeDifference = ((next[1] - current[1]) * Math.PI) / 180
    sum += longitudeDifference * (2 + Math.sin(currentLatitude) + Math.sin(nextLatitude))
  }

  const squareMeters = Math.abs((sum * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2)
  return squareMeters / 10_000
}

function parseRing(coordinateText: string, fileName: string): number[][] {
  const tuples = coordinateText.trim().split(/\s+/).filter(Boolean)
  if (tuples.length > MAX_VERTICES_PER_POLYGON + 1) {
    throw new Error(`Um polígono de “${fileName}” excede o limite de 5.000 vértices.`)
  }

  const coordinates = tuples.map((tuple) => {
    const [longitudeText, latitudeText] = tuple.split(",")
    const longitude = Number(longitudeText)
    const latitude = Number(latitudeText)
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      throw new Error(`Foram encontradas coordenadas inválidas em “${fileName}”.`)
    }
    return [latitude, longitude]
  })

  if (coordinates.length > 1) {
    const first = coordinates[0]
    const last = coordinates[coordinates.length - 1]
    if (first[0] === last[0] && first[1] === last[1]) coordinates.pop()
  }

  const distinctCoordinates = new Set(coordinates.map(([latitude, longitude]) => `${latitude},${longitude}`))
  if (coordinates.length < 3 || distinctCoordinates.size < 3) {
    throw new Error(`Um polígono de “${fileName}” não possui três pontos válidos.`)
  }

  const areaHectares = calculateAreaHectares(coordinates)
  if (!Number.isFinite(areaHectares) || areaHectares <= 0) {
    throw new Error(`Não foi possível calcular a área de um polígono em “${fileName}”.`)
  }

  return coordinates
}

function parseKmlText(source: string, fileName: string): ParsedKmlPasture[] {
  const document = new DOMParser().parseFromString(source, "application/xml")
  if (document.getElementsByTagName("parsererror").length > 0) {
    throw new Error(`O arquivo “${fileName}” contém KML inválido.`)
  }

  const placemarks = descendants(document.documentElement, "Placemark")
  const pastures: ParsedKmlPasture[] = []

  for (const placemark of placemarks) {
    const placemarkName = directChildText(placemark, "name")
    const polygons = descendants(placemark, "Polygon")

    for (const polygon of polygons) {
      const outerBoundary = descendants(polygon, "outerBoundaryIs")[0]
      const coordinatesElement = outerBoundary
        ? descendants(outerBoundary, "coordinates")[0]
        : undefined

      if (!coordinatesElement?.textContent?.trim()) {
        throw new Error(`Um polígono de “${fileName}” não possui contorno externo válido.`)
      }

      if (pastures.length >= MAX_FEATURES) {
        throw new Error(`O limite de ${MAX_FEATURES} pastos por importação foi excedido.`)
      }

      const coordinates = parseRing(coordinatesElement.textContent, fileName)
      const suffix = polygons.length > 1 ? ` ${pastures.length + 1}` : ""
      const fallbackName = `Pasto ${pastures.length + 1}`
      const name = `${placemarkName || fallbackName}${suffix}`.slice(0, 100)

      pastures.push({
        id: crypto.randomUUID(),
        name,
        coordinates,
        areaHectares: calculateAreaHectares(coordinates),
        sourceFile: fileName,
      })
    }
  }

  if (pastures.length === 0) {
    throw new Error(`Nenhum polígono foi encontrado em “${fileName}”.`)
  }

  return pastures
}

export async function parseKmlFiles(files: File[]): Promise<ParsedKmlPasture[]> {
  if (files.length === 0) return []
  if (files.length > 10) {
    throw new Error("Selecione no máximo 10 arquivos por importação.")
  }

  const totalSourceBytes = files.reduce((total, file) => total + file.size, 0)
  if (totalSourceBytes > 25 * 1024 * 1024) {
    throw new Error("O tamanho total dos arquivos excede o limite de 25 MB.")
  }

  const pastures: ParsedKmlPasture[] = []
  for (const file of files) {
    const source = await readKmlFile(file)
    const parsed = parseKmlText(source, file.name)
    if (pastures.length + parsed.length > MAX_FEATURES) {
      throw new Error(`O limite de ${MAX_FEATURES} pastos por importação foi excedido.`)
    }
    pastures.push(...parsed)
  }

  return pastures
}
