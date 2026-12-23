"use client"
import { useState, useEffect, useRef, useCallback, type FormEvent } from "react"
import useSWR from "swr"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Trash2, Save, X, Layers, Satellite, Map, Navigation, Users, Calendar, Leaf, Plus, AlertCircle, Building2, Search, Upload, Pencil } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useFarm } from "@/contexts/farm-context"
import { hasValidCoordinates } from "@/lib/farm-location"
import { normalizeCoordinateRing, parseCoordinateSearch } from "@/lib/coordinate-format"
import { calculateUsefulArea, sumHectares } from "@/lib/pasture-area"
import KmlPastureImportDialog, { type StagedKmlPasture } from "@/components/kml-pasture-import-dialog"

interface Pasture {
  id: string
  nome: string
  numero?: string
  area_hectares: number
  cor: string
  coordenadas: number[][]
  fazenda_id?: string
  created_at: string
}

interface InternalArea {
  id: string
  pasto_id: string
  nome: string
  area_hectares: number
  coordenadas: number[][]
}

interface PendingInternalArea {
  pasto_id: string
  area_hectares: number
  coordenadas: number[][]
}

interface OcupacaoPasto {
  id: string
  pasto_id: string
  lote_id: string
  lote_nome?: string
  quantidade_animais: number
  data_entrada: string
  data_saida_prevista?: string
  data_saida_real?: string
  status: "ativo" | "finalizado"
  observacoes?: string
}

interface AplicacaoDefensivo {
  id: string
  pasto_id: string
  produto: string
  dosagem: string
  data_aplicacao: string
  periodo_carencia_dias: number
  responsavel?: string
  observacoes?: string
}

interface Lote {
  id: string
  nome: string
  quantidade: number
  fazenda_id: string
}

const PASTURE_COLORS = [
  "#22c55e", // green
  "#3b82f6", // blue
  "#f59e0b", // amber
  "#ef4444", // red
  "#8b5cf6", // purple
  "#06b6d4", // cyan
  "#ec4899", // pink
  "#84cc16", // lime
]

declare global {
  interface Window {
    L: any
  }
}

interface MapCoordinates {
  latitude: number
  longitude: number
}

function safePastureColor(color: string) {
  return /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(color) ? color : PASTURE_COLORS[0]
}

function createPasturePopup(pasture: Pasture, occupancy?: OcupacaoPasto) {
  const container = document.createElement("div")
  container.style.padding = "8px"
  container.style.minWidth = "150px"

  const title = document.createElement("h3")
  title.textContent = pasture.nome
  title.style.margin = "0 0 8px"
  title.style.fontWeight = "bold"
  container.append(title)

  const addDetail = (label: string, value: string) => {
    const row = document.createElement("p")
    const labelElement = document.createElement("strong")
    labelElement.textContent = `${label}:`
    row.append(labelElement, ` ${value}`)
    container.append(row)
  }

  if (pasture.numero) addDetail("Número", pasture.numero)
  addDetail("Área", `${pasture.area_hectares.toFixed(2)} ha`)

  const divider = document.createElement("hr")
  divider.style.margin = "8px 0"
  container.append(divider)

  if (occupancy) {
    addDetail("Lote", occupancy.lote_nome || "N/A")
    addDetail("Animais", String(occupancy.quantidade_animais))
    addDetail("Entrada", new Date(occupancy.data_entrada).toLocaleDateString("pt-BR"))
  } else {
    const emptyMessage = document.createElement("em")
    emptyMessage.textContent = "Pasto vazio"
    container.append(emptyMessage)
  }

  return container
}

function createInternalAreaPopup(area: InternalArea) {
  const container = document.createElement("div")
  const title = document.createElement("strong")
  title.textContent = area.nome
  const description = document.createElement("p")
  description.textContent = `${Number(area.area_hectares).toFixed(2)} ha de área interna`
  container.append(title, description)
  return container
}

function createPastureLabel(pasture: Pasture, occupancy: OcupacaoPasto | undefined, color: string) {
  const container = document.createElement("div")
  container.style.border = `2px solid ${occupancy ? "#ffffff" : color}`
  container.style.borderRadius = occupancy ? "8px" : "6px"
  container.style.padding = occupancy ? "6px 10px" : "4px 8px"
  container.style.fontSize = "11px"
  container.style.fontWeight = "bold"
  container.style.textAlign = "center"
  container.style.boxShadow = occupancy ? "0 2px 6px rgba(0,0,0,0.4)" : "0 2px 4px rgba(0,0,0,0.3)"
  container.style.background = occupancy ? "rgba(34, 197, 94, 0.95)" : "rgba(255, 255, 255, 0.95)"
  container.style.color = occupancy ? "#ffffff" : "#333333"

  if (occupancy) {
    const count = document.createElement("div")
    count.textContent = String(occupancy.quantidade_animais)
    count.style.fontSize = "14px"

    const caption = document.createElement("div")
    caption.textContent = "animais"
    caption.style.fontSize = "9px"
    caption.style.opacity = "0.9"

    container.append(count, caption)
  } else {
    const label = document.createElement("div")
    label.textContent = `${pasture.numero || pasture.nome}\n${pasture.area_hectares.toFixed(1)} ha`
    label.style.whiteSpace = "pre-line"
    container.append(label)
  }

  return container
}

async function geocodePlace(query: string): Promise<MapCoordinates | null> {
  const url = new URL("https://nominatim.openstreetmap.org/search")
  url.searchParams.set("format", "jsonv2")
  url.searchParams.set("limit", "1")
  url.searchParams.set("accept-language", "pt-BR")
  url.searchParams.set("q", query)

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
  })
  if (!response.ok) throw new Error("Não foi possível consultar o serviço de localização")

  const results = (await response.json()) as Array<{ lat: string; lon: string }>
  const latitude = Number(results[0]?.lat)
  const longitude = Number(results[0]?.lon)
  if (!hasValidCoordinates(latitude, longitude)) return null

  return { latitude, longitude }
}

function loadLeafletLibraries(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.L) {
      resolve()
      return
    }

    const cssLink = document.createElement("link")
    cssLink.rel = "stylesheet"
    cssLink.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    document.head.appendChild(cssLink)

    const drawCssLink = document.createElement("link")
    drawCssLink.rel = "stylesheet"
    drawCssLink.href = "https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.css"
    document.head.appendChild(drawCssLink)

    const leafletScript = document.createElement("script")
    leafletScript.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
    leafletScript.async = true
    leafletScript.onload = () => {
      const drawScript = document.createElement("script")
      drawScript.src = "https://unpkg.com/leaflet-draw@1.0.4/dist/leaflet.draw.js"
      drawScript.async = true
      drawScript.onload = () => {
        const geometryScript = document.createElement("script")
        geometryScript.src = "https://unpkg.com/leaflet-geometryutil@0.10.1/src/leaflet.geometryutil.js"
        geometryScript.async = true
        geometryScript.onload = () => resolve()
        geometryScript.onerror = () => reject(new Error("Failed to load GeometryUtil"))
        document.head.appendChild(geometryScript)
      }
      drawScript.onerror = () => reject(new Error("Failed to load Leaflet Draw"))
      document.head.appendChild(drawScript)
    }
    leafletScript.onerror = () => reject(new Error("Failed to load Leaflet"))
    document.head.appendChild(leafletScript)
  })
}

export default function PastureMapInterface() {
  const { selectedFarmIds, selectedFarm, fazendas } = useFarm()
  const [pastures, setPastures] = useState<Pasture[]>([])
  const [internalAreas, setInternalAreas] = useState<InternalArea[]>([])
  const [pendingInternalArea, setPendingInternalArea] = useState<PendingInternalArea | null>(null)
  const [newInternalAreaName, setNewInternalAreaName] = useState("")
  const [internalAreaError, setInternalAreaError] = useState<string | null>(null)
  const [isDrawingInternalArea, setIsDrawingInternalArea] = useState(false)
  const [ocupacoes, setOcupacoes] = useState<OcupacaoPasto[]>([])
  const [aplicacoes, setAplicacoes] = useState<AplicacaoDefensivo[]>([])
  const [lotes, setLotes] = useState<Lote[]>([])
  const [selectedPasture, setSelectedPasture] = useState<Pasture | null>(null)
  const [isEditingPasture, setIsEditingPasture] = useState(false)
  const [editPastureForm, setEditPastureForm] = useState({ nome: "", numero: "", cor: PASTURE_COLORS[0] })
  const [editPastureError, setEditPastureError] = useState<string | null>(null)
  const [isDrawing, setIsDrawing] = useState(false)
  const [newPastureName, setNewPastureName] = useState("")
  const [newPastureNumber, setNewPastureNumber] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [mapInitialized, setMapInitialized] = useState(false)
  const [mapType, setMapType] = useState<"satellite" | "street" | "terrain">("satellite")
  const [mapSearchTerm, setMapSearchTerm] = useState("")
  const [mapSearchError, setMapSearchError] = useState<string | null>(null)
  const [searchingMap, setSearchingMap] = useState(false)
  const [isKmlImportDialogOpen, setIsKmlImportDialogOpen] = useState(false)
  
  // Dialog states
  const [isOcupacaoDialogOpen, setIsOcupacaoDialogOpen] = useState(false)
  const [isDefensivoDialogOpen, setIsDefensivoDialogOpen] = useState(false)
  const [ocupacaoForm, setOcupacaoForm] = useState({
    lote_id: "",
    quantidade_animais: "",
    data_entrada: new Date().toISOString().split("T")[0],
    data_saida_prevista: "",
    observacoes: "",
  })
  const [defensivoForm, setDefensivoForm] = useState({
    produto: "",
    dosagem: "",
    data_aplicacao: new Date().toISOString().split("T")[0],
    periodo_carencia_dias: "14",
    responsavel: "",
    observacoes: "",
  })

  const mapRef = useRef<any>(null)
  const drawControlRef = useRef<any>(null)
  const drawnItemsRef = useRef<any>(null)
  const activeDrawHandlerRef = useRef<any>(null)
  const drawingModeRef = useRef<"pasture" | "internal">("pasture")
  const drawingTargetPastureIdRef = useRef<string | null>(null)
  const pendingInternalAreaLayerRef = useRef<any>(null)
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const searchMarkerRef = useRef<any>(null)
  const manualMapSearchRef = useRef(false)
  const mapInitializationInProgressRef = useRef(false)
  const supabase = createClient()

  const selectedFarmData = fazendas.find((fazenda) => fazenda.id === selectedFarm)
  const selectedFarmName =
    selectedFarmData?.nome ||
    (selectedFarmIds?.length ? `${selectedFarmIds.length} fazendas selecionadas` : "Todas as Fazendas")
  const selectedFarmCoordinates =
    selectedFarmData && hasValidCoordinates(selectedFarmData.latitude, selectedFarmData.longitude)
      ? {
          latitude: Number(selectedFarmData.latitude),
          longitude: Number(selectedFarmData.longitude),
        }
      : null
  const selectedFarmLatitude = selectedFarmCoordinates?.latitude
  const selectedFarmLongitude = selectedFarmCoordinates?.longitude
  const pastureCount = pastures.length
  const farmGeocodeQuery = selectedFarmData && !selectedFarmCoordinates
    ? [
        selectedFarmData.cidade,
        selectedFarmData.estado,
        selectedFarmData.cidade && !selectedFarmData.fora_do_brasil ? "Brasil" : null,
        !selectedFarmData.cidade ? selectedFarmData.localizacao : null,
      ].filter(Boolean).join(", ")
    : null
  const { data: geocodedFarmLocation } = useSWR(
    farmGeocodeQuery ? `farm-geocode:${farmGeocodeQuery}` : null,
    (key: string) => geocodePlace(key.slice("farm-geocode:".length)),
    { dedupingInterval: 86_400_000, revalidateOnFocus: false, shouldRetryOnError: false },
  )
  const geocodedFarmLatitude = geocodedFarmLocation?.latitude
  const geocodedFarmLongitude = geocodedFarmLocation?.longitude

  const centerMapAt = useCallback((latitude: number, longitude: number, zoom: number, label: string) => {
    const map = mapRef.current
    if (!map || !hasValidCoordinates(latitude, longitude)) return

    map.setView([latitude, longitude], zoom)
    if (searchMarkerRef.current) map.removeLayer(searchMarkerRef.current)
    searchMarkerRef.current = window.L.marker([latitude, longitude]).addTo(map)
    const popupContent = document.createElement("span")
    popupContent.textContent = label
    searchMarkerRef.current.bindPopup(popupContent)
  }, [])

  const handleMapSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = mapSearchTerm.trim()
    if (!query) return

    manualMapSearchRef.current = true
    setSearchingMap(true)
    setMapSearchError(null)
    try {
      const coordinates = parseCoordinateSearch(query)
      if (coordinates === "invalid-range") {
        setMapSearchError("As coordenadas devem estar entre -90/90 de latitude e -180/180 de longitude.")
        return
      }
      if (coordinates) {
        centerMapAt(coordinates[0], coordinates[1], 15, "Coordenadas pesquisadas")
        return
      }

      const place = await geocodePlace(query)
      if (!place) {
        setMapSearchError("Nenhum local encontrado. Tente informar cidade, estado ou coordenadas.")
        return
      }
      centerMapAt(place.latitude, place.longitude, 13, query)
    } catch {
      setMapSearchError("Não foi possível buscar o local agora. Tente novamente.")
    } finally {
      setSearchingMap(false)
    }
  }

  useEffect(() => {
    manualMapSearchRef.current = false
  }, [selectedFarmIds])

  useEffect(() => {
    if (!mapInitialized || !selectedFarm || manualMapSearchRef.current) return

    if (selectedFarmLatitude !== undefined && selectedFarmLongitude !== undefined) {
      centerMapAt(selectedFarmLatitude, selectedFarmLongitude, 16, selectedFarmName)
    } else if (geocodedFarmLatitude !== undefined && geocodedFarmLongitude !== undefined) {
      centerMapAt(
        geocodedFarmLatitude,
        geocodedFarmLongitude,
        12,
        [selectedFarmData?.cidade, selectedFarmData?.estado].filter(Boolean).join(", ") || selectedFarmName,
      )
    }
  }, [
    mapInitialized,
    selectedFarm,
    centerMapAt,
    selectedFarmLatitude,
    selectedFarmLongitude,
    geocodedFarmLatitude,
    geocodedFarmLongitude,
    selectedFarmData?.cidade,
    selectedFarmData?.estado,
    selectedFarmName,
  ])

  const loadData = useCallback(async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        return
      }

      // Load pastures
      let pasturesQuery = supabase.from("pastos").select("*")
      if (selectedFarmIds) {
        pasturesQuery = pasturesQuery.in("fazenda_id", selectedFarmIds)
      }
      const { data: pasturesData, error: pasturesError } = await pasturesQuery
      if (pasturesError) throw pasturesError

      const pastureIds = (pasturesData || []).map((pasture) => pasture.id)
      let internalAreasData: InternalArea[] = []
      if (pastureIds.length > 0) {
        const { data: internalAreasResult, error: internalAreasError } = await supabase
          .from("areas_internas_pastos")
          .select("id, pasto_id, nome, area_hectares, coordenadas")
          .in("pasto_id", pastureIds)
        if (internalAreasError) throw internalAreasError
        internalAreasData = (internalAreasResult || []).map((area) => ({
          ...area,
          area_hectares: Number(area.area_hectares),
          coordenadas: normalizeCoordinateRing(area.coordenadas) || [],
        }))
      }

      // Load lotes with animal count
      let lotesQuery = supabase.from("lotes").select("id, nome, fazenda_id, capacidade_animais")
      if (selectedFarmIds) {
        lotesQuery = lotesQuery.in("fazenda_id", selectedFarmIds)
      }
      const { data: lotesData, error: lotesError } = await lotesQuery

      // Count animals for each lote
      const lotesWithCount = await Promise.all(
        (lotesData || []).map(async (lote) => {
          const { count } = await supabase
            .from("gado")
            .select("*", { count: "exact", head: true })
            .eq("lote_id", lote.id)
            .eq("ativo", true)
          return { ...lote, quantidade: count || 0 }
        })
      )

      // Load ocupacoes
      let ocupacoesData: any[] = []
      if (selectedFarmIds === null || lotesData?.length) {
        let ocupacoesQuery = supabase
          .from("ocupacao_pastos")
          .select("*, lotes(nome)")
          .eq("status", "ativo")

        if (selectedFarmIds !== null) {
          ocupacoesQuery = ocupacoesQuery.in(
            "lote_id",
            (lotesData || []).map((lote) => lote.id),
          )
        }

        const { data } = await ocupacoesQuery
        ocupacoesData = data || []
      }

      // Load aplicacoes
      let aplicacoesQuery = supabase
        .from("aplicacao_defensivos")
        .select("*")
        .order("data_aplicacao", { ascending: false })
      if (selectedFarmIds) {
        aplicacoesQuery = aplicacoesQuery.in("fazenda_id", selectedFarmIds)
      }
      const { data: aplicacoesData } = await aplicacoesQuery

      setPastures((pasturesData || []).map((pasture) => ({
        ...pasture,
        area_hectares: Number(pasture.area_hectares),
        coordenadas: normalizeCoordinateRing(pasture.coordenadas) || [],
      })))
      setInternalAreas(internalAreasData)
      setLotes(lotesWithCount || [])
      setOcupacoes(
        (ocupacoesData || []).map((o: any) => ({
          ...o,
          lote_nome: o.lotes?.nome,
        }))
      )
      setAplicacoes(aplicacoesData || [])
    } catch (error) {
      console.error("Erro ao carregar dados:", error)
    }
  }, [selectedFarmIds, supabase])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const initializeLeafletMap = useCallback(async () => {
    if (mapRef.current) {
      if (selectedFarmLatitude !== undefined && selectedFarmLongitude !== undefined) {
        centerMapAt(selectedFarmLatitude, selectedFarmLongitude, 16, selectedFarmName)
      }
      return
    }
    if (mapInitializationInProgressRef.current) return

    mapInitializationInProgressRef.current = true
    try {
      await loadLeafletLibraries()

      if (!mapContainerRef.current) {
        throw new Error("Map container not found")
      }

      const lastPastureLocation = localStorage.getItem("lastPastureLocation")
      const hasSelectedFarmCoordinates =
        selectedFarmLatitude !== undefined && selectedFarmLongitude !== undefined
      let initialCenter = hasSelectedFarmCoordinates
        ? [selectedFarmLatitude, selectedFarmLongitude]
        : [-16.6869, -49.2648]
      let initialZoom = hasSelectedFarmCoordinates ? 16 : 12

      if (!hasSelectedFarmCoordinates && lastPastureLocation) {
        try {
          const location = JSON.parse(lastPastureLocation)
          if (hasValidCoordinates(location.lat, location.lng)) {
            initialCenter = [location.lat, location.lng]
            initialZoom = 16
          }
        } catch {}
      }

      const map = window.L.map(mapContainerRef.current, {
        center: initialCenter,
        zoom: initialZoom,
        zoomControl: true,
        attributionControl: true,
      })

      const satelliteLayer = window.L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
          attribution: "&copy; Esri",
          maxZoom: 18,
        }
      )

      const streetLayer = window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 18,
      })

      const terrainLayer = window.L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenTopoMap",
        maxZoom: 17,
      })

      satelliteLayer.addTo(map)

      const baseLayers = {
        Satelite: satelliteLayer,
        Ruas: streetLayer,
        Terreno: terrainLayer,
      }

      window.L.control.layers(baseLayers).addTo(map)

      const drawnItems = new window.L.FeatureGroup()
      map.addLayer(drawnItems)

      const drawControl = new window.L.Control.Draw({
        position: "topright",
        draw: {
          polygon: {
            allowIntersection: false,
            shapeOptions: { color: "#22c55e", fillOpacity: 0.3, weight: 3 },
          },
          rectangle: {
            shapeOptions: { color: "#22c55e", fillOpacity: 0.3, weight: 3 },
          },
          circle: false,
          polyline: false,
          marker: false,
          circlemarker: false,
        },
        edit: {
          featureGroup: drawnItems,
          remove: true,
        },
      })

      map.addControl(drawControl)

      map.on(window.L.Draw.Event.CREATED, (event: any) => {
        const layer = event.layer
        const type = event.layerType
        const isInternalArea = drawingModeRef.current === "internal"
        const targetPastureId = drawingTargetPastureIdRef.current

        let coordinates: number[][] = []
        let area = 0

        if (type === "polygon") {
          coordinates = layer.getLatLngs()[0].map((latLng: any) => [latLng.lat, latLng.lng])
          area = window.L.GeometryUtil.geodesicArea(layer.getLatLngs()[0]) / 10000
        } else if (type === "rectangle") {
          const bounds = layer.getBounds()
          coordinates = [
            [bounds.getNorth(), bounds.getEast()],
            [bounds.getNorth(), bounds.getWest()],
            [bounds.getSouth(), bounds.getWest()],
            [bounds.getSouth(), bounds.getEast()],
          ]
          area = window.L.GeometryUtil.geodesicArea([
            window.L.latLng(bounds.getNorth(), bounds.getEast()),
            window.L.latLng(bounds.getNorth(), bounds.getWest()),
            window.L.latLng(bounds.getSouth(), bounds.getWest()),
            window.L.latLng(bounds.getSouth(), bounds.getEast()),
          ]) / 10000
        }

        if (isInternalArea) {
          drawingModeRef.current = "pasture"
          drawingTargetPastureIdRef.current = null
          activeDrawHandlerRef.current = null
          setIsDrawingInternalArea(false)

          if (!targetPastureId || coordinates.length < 3 || !Number.isFinite(area) || area <= 0) {
            setInternalAreaError("Desenhe um polígono válido para continuar.")
            return
          }

          layer.setStyle({ color: "#d97706", fillColor: "#d97706", fillOpacity: 0.3, weight: 2 })
          drawnItems.addLayer(layer)
          pendingInternalAreaLayerRef.current = layer
          setPendingInternalArea({ pasto_id: targetPastureId, area_hectares: area, coordenadas: coordinates })
          setInternalAreaError(null)
          setNewInternalAreaName("")
          return
        }

        if (coordinates.length < 3 || !Number.isFinite(area) || area <= 0) return

        const color = PASTURE_COLORS[pastureCount % PASTURE_COLORS.length]
        layer.setStyle({ color, fillColor: color, fillOpacity: 0.3, weight: 3 })
        drawnItems.addLayer(layer)

        const lats = coordinates.map((coordinate) => coordinate[0])
        const lngs = coordinates.map((coordinate) => coordinate[1])
        const centerLat = lats.reduce((sum, latitude) => sum + latitude, 0) / lats.length
        const centerLng = lngs.reduce((sum, longitude) => sum + longitude, 0) / lngs.length
        localStorage.setItem("lastPastureLocation", JSON.stringify({ lat: centerLat, lng: centerLng }))

        setSelectedPasture({
          id: "",
          nome: "",
          area_hectares: area,
          cor: color,
          coordenadas: coordinates,
          created_at: new Date().toISOString(),
        })
        setIsDrawing(true)
      })

      mapRef.current = map
      drawControlRef.current = drawControl
      drawnItemsRef.current = drawnItems
      if (selectedFarmLatitude !== undefined && selectedFarmLongitude !== undefined) {
        centerMapAt(selectedFarmLatitude, selectedFarmLongitude, 16, selectedFarmName)
      }
      setMapInitialized(true)
      setLoading(false)
    } catch (error) {
      console.error("Erro ao inicializar mapa:", error)
      setError(`Erro ao carregar mapa: ${error}`)
      setLoading(false)
    } finally {
      mapInitializationInProgressRef.current = false
    }
  }, [centerMapAt, pastureCount, selectedFarmLatitude, selectedFarmLongitude, selectedFarmName])

  useEffect(() => {
    void initializeLeafletMap()
  }, [initializeLeafletMap])

  const getOcupacaoForPasture = useCallback((pastureId: string) => {
    return ocupacoes.find((o) => o.pasto_id === pastureId && o.status === "ativo")
  }, [ocupacoes])

  const getAplicacoesForPasture = (pastureId: string) => {
    return aplicacoes.filter((a) => a.pasto_id === pastureId)
  }

  const getInternalAreasForPasture = (pastureId: string) => {
    return internalAreas.filter((area) => area.pasto_id === pastureId)
  }

  useEffect(() => {
    if (!mapRef.current || !drawnItemsRef.current || !window.L) return

    drawnItemsRef.current.clearLayers()

    pastures.forEach((pasture) => {
      const coordinates = normalizeCoordinateRing(pasture.coordenadas)
      if (!coordinates) return

      const ocupacao = getOcupacaoForPasture(pasture.id)
      const pastureColor = safePastureColor(pasture.cor || PASTURE_COLORS[0])
      const polygon = window.L.polygon(coordinates, {
        color: pastureColor,
        fillColor: pastureColor,
        fillOpacity: ocupacao ? 0.5 : 0.3,
        weight: 3,
      })

      polygon.bindPopup(createPasturePopup(pasture, ocupacao))
      polygon.on("click", () => setSelectedPasture(pasture))
      drawnItemsRef.current.addLayer(polygon)

      const lats = coordinates.map((coordinate) => coordinate[0])
      const lngs = coordinates.map((coordinate) => coordinate[1])
      const centerLat = lats.reduce((sum, latitude) => sum + latitude, 0) / lats.length
      const centerLng = lngs.reduce((sum, longitude) => sum + longitude, 0) / lngs.length
      const label = window.L.marker([centerLat, centerLng], {
        icon: window.L.divIcon({
          className: "pasture-label",
          html: createPastureLabel(pasture, ocupacao, pastureColor),
          iconSize: [80, 50],
          iconAnchor: [40, 25],
        }),
      })
      drawnItemsRef.current.addLayer(label)
    })

    internalAreas.forEach((area) => {
      const coordinates = normalizeCoordinateRing(area.coordenadas)
      if (!coordinates) return

      const polygon = window.L.polygon(coordinates, {
        color: "#d97706",
        fillColor: "#d97706",
        fillOpacity: 0.3,
        weight: 2,
        dashArray: "5 4",
      })
      polygon.bindPopup(createInternalAreaPopup(area))
      drawnItemsRef.current.addLayer(polygon)
    })
  }, [getOcupacaoForPasture, pastures, internalAreas])

  const savePasture = async () => {
    if (!selectedPasture || !newPastureName.trim()) return
    if (!selectedFarm) {
      alert("Selecione apenas uma fazenda no cabeçalho antes de criar um pasto.")
      return
    }

    setSaving(true)
    try {
      const { data, error } = await supabase
        .from("pastos")
        .insert({
          nome: newPastureName.trim(),
          numero: newPastureNumber.trim() || null,
          area_hectares: selectedPasture.area_hectares,
          cor: selectedPasture.cor,
          coordenadas: selectedPasture.coordenadas,
          fazenda_id: selectedFarm,
        })
        .select()
        .single()

      if (error) throw error

      setPastures([...pastures, data])
      setNewPastureName("")
      setNewPastureNumber("")
      setSelectedPasture(null)
      setIsDrawing(false)
    } catch (err) {
      console.error("Erro ao salvar pasto:", err)
      alert("Erro ao salvar pasto. Tente novamente.")
    } finally {
      setSaving(false)
    }
  }

  const beginPastureEdit = () => {
    if (!selectedPasture?.id) return
    setEditPastureForm({
      nome: selectedPasture.nome,
      numero: selectedPasture.numero || "",
      cor: safePastureColor(selectedPasture.cor),
    })
    setEditPastureError(null)
    setIsEditingPasture(true)
  }

  const savePastureDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedPasture?.id) return

    const nome = editPastureForm.nome.trim()
    if (!nome) {
      setEditPastureError("Informe o nome do pasto.")
      return
    }

    const numero = editPastureForm.numero.trim()
    const cor = safePastureColor(editPastureForm.cor)
    setSaving(true)
    setEditPastureError(null)

    try {
      const { data, error } = await supabase
        .from("pastos")
        .update({ nome, numero: numero || null, cor })
        .eq("id", selectedPasture.id)
        .select("id")
        .maybeSingle()

      if (error) throw error
      if (!data) throw new Error("Pasto não encontrado ou sem permissão para editar.")

      const updatedPasture = { ...selectedPasture, nome, numero: numero || undefined, cor }
      setPastures((current) => current.map((pasture) => (
        pasture.id === updatedPasture.id ? updatedPasture : pasture
      )))
      setSelectedPasture(updatedPasture)
      setIsEditingPasture(false)
    } catch (editError) {
      console.error("Erro ao atualizar pasto:", editError)
      setEditPastureError("Não foi possível atualizar o pasto. Verifique sua permissão e tente novamente.")
    } finally {
      setSaving(false)
    }
  }

  const importKmlPastures = async (items: StagedKmlPasture[]) => {
    if (!selectedFarm) {
      throw new Error("Selecione uma fazenda antes de importar os pastos.")
    }

    setSaving(true)
    try {
      const rows = items.map((pasture, index) => ({
        nome: pasture.name.trim() || `Pasto importado ${index + 1}`,
        numero: null,
        area_hectares: pasture.areaHectares,
        cor: PASTURE_COLORS[(pastures.length + index) % PASTURE_COLORS.length],
        coordenadas: pasture.coordinates,
        fazenda_id: selectedFarm,
      }))
      const { data, error } = await supabase.from("pastos").insert(rows).select()
      if (error) throw error
      if (!data?.length) throw new Error("Não foi possível confirmar o cadastro dos pastos.")

      const insertedPastures = data as Pasture[]
      setPastures((current) => [...current, ...insertedPastures])
      const boundsCoordinates = items.flatMap((pasture) => pasture.coordinates)
      if (mapRef.current && window.L?.latLngBounds && boundsCoordinates.length > 0) {
        mapRef.current.fitBounds(window.L.latLngBounds(boundsCoordinates), {
          padding: [24, 24],
          maxZoom: 16,
        })
      }
    } catch (err) {
      console.error("Erro ao importar pastos KML/KMZ:", err)
      throw new Error("Não foi possível salvar os pastos. Confira sua conexão e tente novamente.")
    } finally {
      setSaving(false)
    }
  }

  const startDrawingInternalArea = () => {
    if (!selectedPasture?.id || !mapRef.current || !window.L?.Draw?.Polygon) return

    drawingModeRef.current = "internal"
    drawingTargetPastureIdRef.current = selectedPasture.id
    setIsDrawingInternalArea(true)
    setPendingInternalArea(null)
    setInternalAreaError(null)

    try {
      const handler = new window.L.Draw.Polygon(mapRef.current, {
        allowIntersection: false,
        shapeOptions: { color: "#d97706", fillOpacity: 0.3, weight: 2, dashArray: "5 4" },
      })
      activeDrawHandlerRef.current = handler
      handler.enable()
    } catch (drawError) {
      drawingModeRef.current = "pasture"
      drawingTargetPastureIdRef.current = null
      setIsDrawingInternalArea(false)
      setInternalAreaError("Não foi possível iniciar o desenho da área interna.")
      console.error("Erro ao iniciar desenho de área interna:", drawError)
    }
  }

  const cancelInternalAreaDrawing = () => {
    activeDrawHandlerRef.current?.disable()
    activeDrawHandlerRef.current = null
    drawingModeRef.current = "pasture"
    drawingTargetPastureIdRef.current = null
    setIsDrawingInternalArea(false)
    setPendingInternalArea(null)
    setNewInternalAreaName("")
    setInternalAreaError(null)

    if (pendingInternalAreaLayerRef.current && drawnItemsRef.current) {
      drawnItemsRef.current.removeLayer(pendingInternalAreaLayerRef.current)
    }
    pendingInternalAreaLayerRef.current = null
  }

  const saveInternalArea = async () => {
    if (!pendingInternalArea) return
    const name = newInternalAreaName.trim()
    if (!name || name.length > 120) {
      setInternalAreaError("Informe um nome de até 120 caracteres para a área.")
      return
    }

    const pasture = pastures.find((item) => item.id === pendingInternalArea.pasto_id)
    if (!pasture) {
      setInternalAreaError("O pasto selecionado não está mais disponível.")
      return
    }

    const existingArea = sumHectares(getInternalAreasForPasture(pasture.id))
    const availableArea = calculateUsefulArea(pasture.area_hectares, existingArea)
    if (pendingInternalArea.area_hectares > availableArea + 0.0001) {
      setInternalAreaError(`A área desenhada excede os ${availableArea.toFixed(2)} ha disponíveis neste pasto.`)
      return
    }

    const coordinates = normalizeCoordinateRing(pendingInternalArea.coordenadas)
    if (!coordinates) {
      setInternalAreaError("As coordenadas da área desenhada são inválidas.")
      return
    }

    setSaving(true)
    setInternalAreaError(null)
    try {
      const { data, error } = await supabase
        .from("areas_internas_pastos")
        .insert({
          pasto_id: pasture.id,
          nome: name,
          area_hectares: pendingInternalArea.area_hectares,
          coordenadas: coordinates,
        })
        .select("id, pasto_id, nome, area_hectares, coordenadas")
        .single()

      if (error) throw error

      setInternalAreas((current) => [
        ...current,
        {
          ...data,
          area_hectares: Number(data.area_hectares),
          coordenadas: normalizeCoordinateRing(data.coordenadas) || coordinates,
        },
      ])
      setPendingInternalArea(null)
      setNewInternalAreaName("")
      pendingInternalAreaLayerRef.current = null
    } catch (saveError) {
      console.error("Erro ao salvar área interna:", saveError)
      setInternalAreaError("Não foi possível salvar a área interna. Tente novamente.")
    } finally {
      setSaving(false)
    }
  }

  const deleteInternalArea = async (area: InternalArea) => {
    if (!confirm(`Excluir a área interna “${area.nome}”?`)) return

    setSaving(true)
    try {
      const { error } = await supabase.from("areas_internas_pastos").delete().eq("id", area.id)
      if (error) throw error
      setInternalAreas((current) => current.filter((item) => item.id !== area.id))
    } catch (deleteError) {
      console.error("Erro ao excluir área interna:", deleteError)
      setInternalAreaError("Não foi possível excluir a área interna.")
    } finally {
      setSaving(false)
    }
  }

  const deletePasture = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir este pasto?")) return

    try {
      const { error } = await supabase.from("pastos").delete().eq("id", id)
      if (error) throw error

      setPastures((current) => current.filter((pasture) => pasture.id !== id))
      setInternalAreas((current) => current.filter((area) => area.pasto_id !== id))
      setSelectedPasture(null)
    } catch (err) {
      console.error("Erro ao excluir pasto:", err)
      alert("Erro ao excluir pasto.")
    }
  }

  const cancelDrawing = () => {
    setIsDrawing(false)
    setSelectedPasture(null)
    setNewPastureName("")
    setNewPastureNumber("")

    if (drawnItemsRef.current) {
      const layers = drawnItemsRef.current.getLayers()
      if (layers.length > 0) {
        const lastLayer = layers[layers.length - 1]
        drawnItemsRef.current.removeLayer(lastLayer)
      }
    }
  }

  const handleSaveOcupacao = async () => {
    if (!selectedPasture?.id || !ocupacaoForm.lote_id || !ocupacaoForm.quantidade_animais) return

    setSaving(true)
    try {
      const { error } = await supabase.from("ocupacao_pastos").insert({
        pasto_id: selectedPasture.id,
        lote_id: ocupacaoForm.lote_id,
        quantidade_animais: parseInt(ocupacaoForm.quantidade_animais),
        data_entrada: ocupacaoForm.data_entrada,
        data_saida_prevista: ocupacaoForm.data_saida_prevista || null,
        observacoes: ocupacaoForm.observacoes || null,
        status: "ativo",
      })

      if (error) throw error

      await loadData()
      setIsOcupacaoDialogOpen(false)
      setOcupacaoForm({
        lote_id: "",
        quantidade_animais: "",
        data_entrada: new Date().toISOString().split("T")[0],
        data_saida_prevista: "",
        observacoes: "",
      })
    } catch (err) {
      console.error("Erro ao salvar ocupacao:", err)
      alert("Erro ao registrar ocupacao.")
    } finally {
      setSaving(false)
    }
  }

  const handleSaveDefensivo = async () => {
    if (!selectedPasture?.id || !defensivoForm.produto || !defensivoForm.dosagem) return

    setSaving(true)
    try {
      const { error } = await supabase.from("aplicacao_defensivos").insert({
        pasto_id: selectedPasture.id,
        produto: defensivoForm.produto,
        dosagem: defensivoForm.dosagem,
        data_aplicacao: defensivoForm.data_aplicacao,
        periodo_carencia_dias: parseInt(defensivoForm.periodo_carencia_dias),
        responsavel: defensivoForm.responsavel || null,
        observacoes: defensivoForm.observacoes || null,
      })

      if (error) throw error

      await loadData()
      setIsDefensivoDialogOpen(false)
      setDefensivoForm({
        produto: "",
        dosagem: "",
        data_aplicacao: new Date().toISOString().split("T")[0],
        periodo_carencia_dias: "14",
        responsavel: "",
        observacoes: "",
      })
    } catch (err) {
      console.error("Erro ao salvar defensivo:", err)
      alert("Erro ao registrar aplicacao.")
    } finally {
      setSaving(false)
    }
  }

  const finalizarOcupacao = async (ocupacaoId: string) => {
    if (!confirm("Deseja finalizar esta ocupacao?")) return

    try {
      const { error } = await supabase
        .from("ocupacao_pastos")
        .update({
          status: "finalizado",
          data_saida_real: new Date().toISOString().split("T")[0],
        })
        .eq("id", ocupacaoId)

      if (error) throw error
      await loadData()
    } catch (err) {
      console.error("Erro ao finalizar ocupacao:", err)
    }
  }

  const centerOnPasture = (pasture: Pasture) => {
    if (!mapRef.current || !pasture.coordenadas?.length) return
    const lats = pasture.coordenadas.map((c) => c[0])
    const lngs = pasture.coordenadas.map((c) => c[1])
    const centerLat = lats.reduce((s, l) => s + l, 0) / lats.length
    const centerLng = lngs.reduce((s, l) => s + l, 0) / lngs.length
    mapRef.current.setView([centerLat, centerLng], 16)
  }

  const totalAnimais = ocupacoes.reduce((sum, o) => sum + o.quantidade_animais, 0)
  const pastosOcupados = ocupacoes.length
  const areaTotal = sumHectares(pastures)
  const areaInternaTotal = sumHectares(internalAreas)
  const areaUtil = calculateUsefulArea(areaTotal, areaInternaTotal)
  const pendingAreaPasture = pendingInternalArea
    ? pastures.find((pasture) => pasture.id === pendingInternalArea.pasto_id)
    : null
  const pendingAreaAvailable = pendingAreaPasture
    ? calculateUsefulArea(
        pendingAreaPasture.area_hectares,
        sumHectares(getInternalAreasForPasture(pendingAreaPasture.id)),
      )
    : 0

  return (
    <div className="space-y-6">
      {/* Status Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Propriedade</CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold truncate">{selectedFarmName}</div>
            <p className="text-xs text-muted-foreground">{pastures.length} pastos mapeados</p>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Área total</CardTitle>
            <Layers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{areaTotal.toFixed(1)} ha</div>
            <p className="text-xs text-muted-foreground">Soma das áreas dos pastos</p>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Área útil</CardTitle>
            <Leaf className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{areaUtil.toFixed(1)} ha</div>
            <p className="text-xs text-muted-foreground">Áreas internas: {areaInternaTotal.toFixed(1)} ha</p>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Animais nos pastos</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalAnimais}</div>
            <p className="text-xs text-muted-foreground">{pastosOcupados} pastos ocupados</p>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Lotação média</CardTitle>
            <Leaf className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {areaUtil > 0 ? (totalAnimais / areaUtil).toFixed(2) : "0"} cab/ha
            </div>
            <p className="text-xs text-muted-foreground">Calculada sobre a área útil</p>
          </CardContent>
        </Card>
      </div>

      {!selectedFarm && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="flex items-center gap-3 py-4">
            <AlertCircle className="h-5 w-5 text-amber-600" />
            <p className="text-amber-800">
              Selecione uma única fazenda no cabeçalho para centralizar o mapa e criar pastos.
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Map */}
        <div className="lg:col-span-3">
          <Card className="hover:shadow-lg transition-shadow">
            <CardHeader className="pb-3">
              <CardTitle className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <Satellite className="h-5 w-5" />
                  Mapeamento de Pastos
                </div>
                <div className="flex gap-2 self-end sm:self-auto">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label="Importar pastos de arquivo KML ou KMZ"
                    title="Importar pastos de arquivo KML ou KMZ"
                    onClick={() => setIsKmlImportDialogOpen(true)}
                    disabled={!selectedFarm || !mapInitialized || isDrawing || isDrawingInternalArea || saving}
                  >
                    <Upload className="size-4" data-icon="inline-start" aria-hidden="true" />
                    <span className="hidden sm:inline">Importar KML/KMZ</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label="Centralizar na fazenda selecionada"
                    title="Centralizar na fazenda selecionada"
                    onClick={() => {
                      if (selectedFarmCoordinates) {
                        centerMapAt(selectedFarmCoordinates.latitude, selectedFarmCoordinates.longitude, 16, selectedFarmName)
                      } else if (geocodedFarmLocation) {
                        centerMapAt(geocodedFarmLocation.latitude, geocodedFarmLocation.longitude, 12, selectedFarmName)
                      } else {
                        mapRef.current?.setView([-16.6869, -49.2648], 12)
                      }
                    }}
                    className="bg-transparent"
                  >
                    <Navigation className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleMapSearch} className="mb-4 flex flex-col gap-2 sm:flex-row">
                <div className="min-w-0 flex-1">
                  <Label className="sr-only" htmlFor="pasture-map-search">
                    Buscar por coordenadas ou local
                  </Label>
                  <Input
                    id="pasture-map-search"
                    value={mapSearchTerm}
                    onChange={(event) => setMapSearchTerm(event.target.value)}
                    placeholder="Coordenadas, GeoJSON ou cidade (ex.: -15.78, -47.92)"
                    autoComplete="off"
                    aria-describedby={mapSearchError ? "pasture-map-search-error" : undefined}
                    aria-invalid={Boolean(mapSearchError)}
                  />
                </div>
                <Button type="submit" disabled={searchingMap || loading || !mapSearchTerm.trim()}>
                  <Search className="mr-2 h-4 w-4" />
                  {searchingMap ? "Buscando..." : "Buscar no mapa"}
                </Button>
              </form>
              <p className="-mt-2 mb-3 text-xs text-muted-foreground">
                Aceita latitude/longitude, decimal com vírgula separado por ;, GeoJSON [longitude, latitude] e WKT POINT. Locais usam OpenStreetMap.
              </p>
              {mapSearchError && (
                <p id="pasture-map-search-error" role="alert" className="mb-3 text-sm text-destructive">
                  {mapSearchError}
                </p>
              )}
              <div className="relative z-0 isolate">
                <div
                  ref={mapContainerRef}
                  className="h-[500px] w-full rounded-lg border"
                />

                {loading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/90 rounded-lg">
                    <div className="text-center">
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
                      <p>Carregando mapa...</p>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Pasture List */}
          <Card className="hover:shadow-lg transition-shadow">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="h-4 w-4" />
                Pastos ({pastures.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {pastures.map((pasture) => {
                  const ocupacao = getOcupacaoForPasture(pasture.id)
                  return (
                    <div
                      key={pasture.id}
                      className={`p-2.5 rounded-lg border cursor-pointer transition-all hover:shadow-md ${
                        selectedPasture?.id === pasture.id
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/50"
                      }`}
                      onClick={() => {
                        setIsEditingPasture(false)
                        setEditPastureError(null)
                        setSelectedPasture(pasture)
                        centerOnPasture(pasture)
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full" style={{ backgroundColor: pasture.cor }}></div>
                          <div>
                            <p className="font-medium text-sm">{pasture.nome}</p>
                            <p className="text-xs text-muted-foreground">{pasture.area_hectares.toFixed(1)} ha</p>
                          </div>
                        </div>
                        {ocupacao && (
                          <Badge variant="default" className="text-xs">
                            {ocupacao.quantidade_animais}
                          </Badge>
                        )}
                      </div>
                    </div>
                  )
                })}

                {pastures.length === 0 && (
                  <p className="text-muted-foreground text-sm text-center py-4">
                    Desenhe no mapa para criar um pasto
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Selected Pasture Details */}
          {selectedPasture && !isDrawing && selectedPasture.id && (
            <Card className="hover:shadow-lg transition-shadow">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="text-base">{selectedPasture.nome}</CardTitle>
                    <CardDescription>{selectedPasture.area_hectares.toFixed(2)} hectares</CardDescription>
                  </div>
                  {!isEditingPasture && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={beginPastureEdit}
                      disabled={saving}
                    >
                      <Pencil data-icon="inline-start" />
                      Editar
                    </Button>
                  )}
                </div>
              </CardHeader>
              {isEditingPasture && (
                <form onSubmit={savePastureDetails} className="flex flex-col gap-3 px-6 pb-4">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="edit-pasture-name">Nome *</Label>
                    <Input
                      id="edit-pasture-name"
                      value={editPastureForm.nome}
                      onChange={(event) => setEditPastureForm((current) => ({ ...current, nome: event.target.value }))}
                      maxLength={120}
                      required
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="edit-pasture-number">Número</Label>
                    <Input
                      id="edit-pasture-number"
                      value={editPastureForm.numero}
                      onChange={(event) => setEditPastureForm((current) => ({ ...current, numero: event.target.value }))}
                      maxLength={40}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <Label htmlFor="edit-pasture-color">Cor</Label>
                    <Input
                      id="edit-pasture-color"
                      type="color"
                      value={editPastureForm.cor}
                      onChange={(event) => setEditPastureForm((current) => ({ ...current, cor: event.target.value }))}
                      className="h-10 w-14 p-1"
                    />
                  </div>
                  {editPastureError && <p role="alert" className="text-sm text-destructive">{editPastureError}</p>}
                  <div className="flex gap-2">
                    <Button type="submit" size="sm" disabled={saving || !editPastureForm.nome.trim()}>
                      <Save data-icon="inline-start" />
                      {saving ? "Salvando..." : "Salvar alterações"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setIsEditingPasture(false)
                        setEditPastureError(null)
                      }}
                      disabled={saving}
                    >
                      Cancelar
                    </Button>
                  </div>
                </form>
              )}
              <CardContent>
                <div className="mb-4 flex flex-col gap-3 rounded-md border bg-muted/30 p-3">
                  <div>
                    <p className="text-sm font-medium">Áreas internas</p>
                    <p className="text-xs text-muted-foreground">
                      {sumHectares(getInternalAreasForPasture(selectedPasture.id)).toFixed(2)} ha ocupados · Área útil: {calculateUsefulArea(selectedPasture.area_hectares, sumHectares(getInternalAreasForPasture(selectedPasture.id))).toFixed(2)} ha
                    </p>
                  </div>

                  {pendingInternalArea ? (
                    <div className="flex flex-col gap-2 rounded-md border bg-background p-3">
                      <Label htmlFor="internal-area-name">Nome da área *</Label>
                      <Input
                        id="internal-area-name"
                        value={newInternalAreaName}
                        onChange={(event) => setNewInternalAreaName(event.target.value)}
                        placeholder="Ex.: açude, mata ou estrutura"
                        maxLength={120}
                      />
                      <p className="text-xs text-muted-foreground">
                        Área desenhada: {pendingInternalArea.area_hectares.toFixed(2)} ha · Disponível no pasto: {pendingAreaAvailable.toFixed(2)} ha
                      </p>
                      {internalAreaError && <p role="alert" className="text-sm text-destructive">{internalAreaError}</p>}
                      <div className="flex gap-2">
                        <Button size="sm" onClick={saveInternalArea} disabled={saving || !newInternalAreaName.trim()}>
                          <Save className="mr-1 h-4 w-4" />
                          {saving ? "Salvando..." : "Salvar área"}
                        </Button>
                        <Button size="sm" variant="outline" onClick={cancelInternalAreaDrawing} disabled={saving}>
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={startDrawingInternalArea}
                        disabled={isDrawingInternalArea || !mapInitialized || !normalizeCoordinateRing(selectedPasture.coordenadas)}
                      >
                        <Plus className="mr-1 h-4 w-4" />
                        {isDrawingInternalArea ? "Desenhe no mapa" : "Mapear área interna"}
                      </Button>
                      {isDrawingInternalArea && (
                        <Button size="sm" variant="ghost" onClick={cancelInternalAreaDrawing}>
                          Cancelar desenho
                        </Button>
                      )}
                    </div>
                  )}

                  {internalAreaError && !pendingInternalArea && (
                    <p role="alert" className="text-sm text-destructive">{internalAreaError}</p>
                  )}

                  <div className="flex flex-col gap-2">
                    {getInternalAreasForPasture(selectedPasture.id).map((area) => (
                      <div key={area.id} className="flex items-center justify-between gap-2 rounded-md bg-background px-2 py-1.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{area.nome}</p>
                          <p className="text-xs text-muted-foreground">{Number(area.area_hectares).toFixed(2)} ha</p>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Excluir área interna ${area.nome}`}
                          title={`Excluir área interna ${area.nome}`}
                          onClick={() => deleteInternalArea(area)}
                          disabled={saving}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                    {getInternalAreasForPasture(selectedPasture.id).length === 0 && (
                      <p className="text-xs text-muted-foreground">Nenhuma área interna cadastrada.</p>
                    )}
                  </div>
                </div>

                <Tabs defaultValue="ocupacao" className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="ocupacao">Ocupacao</TabsTrigger>
                    <TabsTrigger value="defensivos">Defensivos</TabsTrigger>
                  </TabsList>

                  <TabsContent value="ocupacao" className="space-y-3 mt-3">
                    {(() => {
                      const ocupacao = getOcupacaoForPasture(selectedPasture.id)
                      return ocupacao ? (
                        <div className="p-3 bg-green-50 rounded-lg border border-green-200">
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-medium text-green-800">Ocupado</span>
                            <Badge variant="default">{ocupacao.quantidade_animais} animais</Badge>
                          </div>
                          <p className="text-sm text-green-700">Lote: {ocupacao.lote_nome}</p>
                          <p className="text-xs text-green-600">
                            Entrada: {new Date(ocupacao.data_entrada).toLocaleDateString("pt-BR")}
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full mt-2 bg-transparent"
                            onClick={() => finalizarOcupacao(ocupacao.id)}
                          >
                            Finalizar Ocupacao
                          </Button>
                        </div>
                      ) : (
                        <div className="text-center py-2">
                          <p className="text-sm text-muted-foreground mb-2">Pasto vazio</p>
                          <Button size="sm" onClick={() => setIsOcupacaoDialogOpen(true)}>
                            <Plus className="h-4 w-4 mr-1" />
                            Alocar Lote
                          </Button>
                        </div>
                      )
                    })()}
                  </TabsContent>

                  <TabsContent value="defensivos" className="space-y-3 mt-3">
                    <Button size="sm" className="w-full" onClick={() => setIsDefensivoDialogOpen(true)}>
                      <Plus className="h-4 w-4 mr-1" />
                      Registrar Aplicacao
                    </Button>

                    <div className="space-y-2 max-h-32 overflow-y-auto">
                      {getAplicacoesForPasture(selectedPasture.id).map((app) => (
                        <div key={app.id} className="p-2 bg-muted/50 rounded text-xs">
                          <p className="font-medium">{app.produto}</p>
                          <p className="text-muted-foreground">
                            {new Date(app.data_aplicacao).toLocaleDateString("pt-BR")} - {app.dosagem}
                          </p>
                        </div>
                      ))}
                    </div>
                  </TabsContent>
                </Tabs>

                <div className="flex gap-2 mt-4 pt-3 border-t">
                  <Button
                    onClick={() => deletePasture(selectedPasture.id)}
                    variant="destructive"
                    size="sm"
                    className="flex-1"
                  >
                    <Trash2 className="h-4 w-4 mr-1" />
                    Excluir
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* New Pasture Form */}
          {isDrawing && selectedPasture && (
            <Card className="hover:shadow-lg transition-shadow border-primary">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Novo Pasto</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label htmlFor="pasture-name">Nome *</Label>
                  <Input
                    id="pasture-name"
                    value={newPastureName}
                    onChange={(e) => setNewPastureName(e.target.value)}
                    placeholder="Ex: Pasto Norte"
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label htmlFor="pasture-number">Numero</Label>
                  <Input
                    id="pasture-number"
                    value={newPastureNumber}
                    onChange={(e) => setNewPastureNumber(e.target.value)}
                    placeholder="Ex: 001"
                    className="mt-1"
                  />
                </div>

                <div className="p-2 bg-muted/50 rounded">
                  <p className="text-sm"><strong>Area:</strong> {selectedPasture.area_hectares.toFixed(2)} ha</p>
                </div>

                <div className="flex gap-2">
                  <Button onClick={savePasture} disabled={!newPastureName.trim() || saving} className="flex-1">
                    <Save className="h-4 w-4 mr-1" />
                    {saving ? "Salvando..." : "Salvar"}
                  </Button>
                  <Button onClick={cancelDrawing} variant="outline" className="bg-transparent">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <KmlPastureImportDialog
        open={isKmlImportDialogOpen}
        onOpenChange={setIsKmlImportDialogOpen}
        canImport={Boolean(selectedFarm)}
        isSaving={saving}
        onImport={importKmlPastures}
      />

      {/* Ocupacao Dialog */}
      <Dialog open={isOcupacaoDialogOpen} onOpenChange={setIsOcupacaoDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Alocar Lote no Pasto</DialogTitle>
            <DialogDescription>
              Registre a entrada de um lote de animais no pasto {selectedPasture?.nome}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>Lote *</Label>
              {lotes.length === 0 ? (
                <div className="mt-1 p-3 bg-muted/50 rounded-md text-center">
                  <p className="text-sm text-muted-foreground mb-2">Nenhum lote cadastrado</p>
                  <a href="/gado/lotes" className="text-sm text-primary hover:underline">
                    Clique aqui para criar lotes
                  </a>
                </div>
              ) : (
                <Select value={ocupacaoForm.lote_id} onValueChange={(v) => setOcupacaoForm({ ...ocupacaoForm, lote_id: v })}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Selecione um lote" />
                  </SelectTrigger>
                  <SelectContent>
                    {lotes.map((lote) => (
                      <SelectItem key={lote.id} value={lote.id}>
                        {lote.nome} ({lote.quantidade} animais)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div>
              <Label>Quantidade de Animais *</Label>
              <Input
                type="number"
                value={ocupacaoForm.quantidade_animais}
                onChange={(e) => setOcupacaoForm({ ...ocupacaoForm, quantidade_animais: e.target.value })}
                placeholder="Ex: 50"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Data de Entrada</Label>
              <Input
                type="date"
                value={ocupacaoForm.data_entrada}
                onChange={(e) => setOcupacaoForm({ ...ocupacaoForm, data_entrada: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Previsao de Saida</Label>
              <Input
                type="date"
                value={ocupacaoForm.data_saida_prevista}
                onChange={(e) => setOcupacaoForm({ ...ocupacaoForm, data_saida_prevista: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Observacoes</Label>
              <Textarea
                value={ocupacaoForm.observacoes}
                onChange={(e) => setOcupacaoForm({ ...ocupacaoForm, observacoes: e.target.value })}
                placeholder="Observacoes sobre a alocacao"
                className="mt-1"
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsOcupacaoDialogOpen(false)} className="bg-transparent">
              Cancelar
            </Button>
            <Button onClick={handleSaveOcupacao} disabled={saving || !ocupacaoForm.lote_id || !ocupacaoForm.quantidade_animais}>
              {saving ? "Salvando..." : "Registrar Entrada"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Defensivo Dialog */}
      <Dialog open={isDefensivoDialogOpen} onOpenChange={setIsDefensivoDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar Aplicacao de Defensivo</DialogTitle>
            <DialogDescription>
              Registre a aplicacao de herbicida, adubo ou outro produto no pasto {selectedPasture?.nome}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <Label>Produto *</Label>
              <Input
                value={defensivoForm.produto}
                onChange={(e) => setDefensivoForm({ ...defensivoForm, produto: e.target.value })}
                placeholder="Ex: Glifosato, Ureia, etc."
                className="mt-1"
              />
            </div>
            <div>
              <Label>Dosagem *</Label>
              <Input
                value={defensivoForm.dosagem}
                onChange={(e) => setDefensivoForm({ ...defensivoForm, dosagem: e.target.value })}
                placeholder="Ex: 2L/ha, 100kg/ha"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Data da Aplicacao</Label>
              <Input
                type="date"
                value={defensivoForm.data_aplicacao}
                onChange={(e) => setDefensivoForm({ ...defensivoForm, data_aplicacao: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Periodo de Carencia (dias)</Label>
              <Input
                type="number"
                value={defensivoForm.periodo_carencia_dias}
                onChange={(e) => setDefensivoForm({ ...defensivoForm, periodo_carencia_dias: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Responsavel</Label>
              <Input
                value={defensivoForm.responsavel}
                onChange={(e) => setDefensivoForm({ ...defensivoForm, responsavel: e.target.value })}
                placeholder="Nome do responsavel"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Observacoes</Label>
              <Textarea
                value={defensivoForm.observacoes}
                onChange={(e) => setDefensivoForm({ ...defensivoForm, observacoes: e.target.value })}
                placeholder="Observacoes adicionais"
                className="mt-1"
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDefensivoDialogOpen(false)} className="bg-transparent">
              Cancelar
            </Button>
            <Button onClick={handleSaveDefensivo} disabled={saving || !defensivoForm.produto || !defensivoForm.dosagem}>
              {saving ? "Salvando..." : "Registrar Aplicacao"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
