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
import { Trash2, Save, X, Layers, Satellite, Map, Navigation, Users, Calendar, Leaf, Plus, AlertCircle, Building2, Search } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useFarm } from "@/contexts/farm-context"
import { hasValidCoordinates } from "@/lib/farm-location"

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

function parseCoordinateSearch(value: string): MapCoordinates | "invalid-range" | null {
  const parts = value.includes(";")
    ? value.split(";").map((part) => part.trim().replace(",", "."))
    : value.split(/[ ,\s]+/).map((part) => part.trim()).filter(Boolean)

  if (parts.length !== 2 || parts.some((part) => part === "" || !Number.isFinite(Number(part)))) {
    return null
  }

  const [latitude, longitude] = parts.map(Number)
  if (!hasValidCoordinates(latitude, longitude)) return "invalid-range"

  return { latitude, longitude }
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

export default function PastureMapInterface() {
  const { selectedFarmIds, selectedFarm, fazendas } = useFarm()
  const [pastures, setPastures] = useState<Pasture[]>([])
  const [ocupacoes, setOcupacoes] = useState<OcupacaoPasto[]>([])
  const [aplicacoes, setAplicacoes] = useState<AplicacaoDefensivo[]>([])
  const [lotes, setLotes] = useState<Lote[]>([])
  const [selectedPasture, setSelectedPasture] = useState<Pasture | null>(null)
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
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const searchMarkerRef = useRef<any>(null)
  const manualMapSearchRef = useRef(false)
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
        centerMapAt(coordinates.latitude, coordinates.longitude, 15, "Coordenadas pesquisadas")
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
    loadData()
  }, [selectedFarmIds])

  useEffect(() => {
    initializeLeafletMap()
  }, [])

  useEffect(() => {
    manualMapSearchRef.current = false
  }, [selectedFarmIds])

  useEffect(() => {
    if (!mapInitialized || !selectedFarm || manualMapSearchRef.current) return

    if (selectedFarmCoordinates) {
      centerMapAt(
        selectedFarmCoordinates.latitude,
        selectedFarmCoordinates.longitude,
        16,
        selectedFarmName,
      )
    } else if (geocodedFarmLocation) {
      centerMapAt(
        geocodedFarmLocation.latitude,
        geocodedFarmLocation.longitude,
        12,
        [selectedFarmData?.cidade, selectedFarmData?.estado].filter(Boolean).join(", ") || selectedFarmName,
      )
    }
  }, [
    mapInitialized,
    selectedFarm,
    centerMapAt,
    selectedFarmCoordinates?.latitude,
    selectedFarmCoordinates?.longitude,
    geocodedFarmLocation?.latitude,
    geocodedFarmLocation?.longitude,
    selectedFarmData?.cidade,
    selectedFarmData?.estado,
    selectedFarmName,
  ])

  const loadData = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        console.log("[v0] No user found in pasture map")
        return
      }

      // Load pastures
      let pasturesQuery = supabase.from("pastos").select("*")
      if (selectedFarmIds) {
        pasturesQuery = pasturesQuery.in("fazenda_id", selectedFarmIds)
      }
      const { data: pasturesData, error: pasturesError } = await pasturesQuery
      console.log("[v0] Pastures loaded:", pasturesData?.length || 0, pasturesError)

      // Load lotes with animal count
      let lotesQuery = supabase.from("lotes").select("id, nome, fazenda_id, capacidade_animais")
      if (selectedFarmIds) {
        lotesQuery = lotesQuery.in("fazenda_id", selectedFarmIds)
      }
      const { data: lotesData, error: lotesError } = await lotesQuery
      console.log("[v0] Lotes loaded:", lotesData?.length || 0, lotesData, lotesError)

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

      setPastures(pasturesData || [])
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
  }

  const initializeLeafletMap = async () => {
    try {
      await loadLeafletLibraries()

      if (!mapContainerRef.current) {
        throw new Error("Map container not found")
      }

      const lastPastureLocation = localStorage.getItem("lastPastureLocation")
      let initialCenter = selectedFarmCoordinates
        ? [selectedFarmCoordinates.latitude, selectedFarmCoordinates.longitude]
        : [-16.6869, -49.2648]
      let initialZoom = selectedFarmCoordinates ? 16 : 12

      if (!selectedFarmCoordinates && lastPastureLocation) {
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

        const color = PASTURE_COLORS[pastures.length % PASTURE_COLORS.length]
        layer.setStyle({ color, fillColor: color, fillOpacity: 0.3, weight: 3 })
        drawnItems.addLayer(layer)

        const lats = coordinates.map((c) => c[0])
        const lngs = coordinates.map((c) => c[1])
        const centerLat = lats.reduce((s, l) => s + l, 0) / lats.length
        const centerLng = lngs.reduce((s, l) => s + l, 0) / lngs.length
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
      if (selectedFarmCoordinates) {
        centerMapAt(
          selectedFarmCoordinates.latitude,
          selectedFarmCoordinates.longitude,
          16,
          selectedFarmName,
        )
      }
      setMapInitialized(true)
      setLoading(false)
    } catch (error) {
      console.error("Erro ao inicializar mapa:", error)
      setError(`Erro ao carregar mapa: ${error}`)
      setLoading(false)
    }
  }

  const loadLeafletLibraries = (): Promise<void> => {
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

  const getOcupacaoForPasture = (pastureId: string) => {
    return ocupacoes.find((o) => o.pasto_id === pastureId && o.status === "ativo")
  }

  const getAplicacoesForPasture = (pastureId: string) => {
    return aplicacoes.filter((a) => a.pasto_id === pastureId)
  }

  useEffect(() => {
    if (!mapRef.current || !drawnItemsRef.current || !window.L) return

    drawnItemsRef.current.clearLayers()

    pastures.forEach((pasture) => {
      if (pasture.coordenadas && pasture.coordenadas.length > 0) {
        const coordinates = pasture.coordenadas.map((coord) => [coord[0], coord[1]])
        const ocupacao = getOcupacaoForPasture(pasture.id)

        const pastureColor = safePastureColor(pasture.cor)
        const polygon = window.L.polygon(coordinates, {
          color: pastureColor,
          fillColor: pastureColor,
          fillOpacity: ocupacao ? 0.5 : 0.3,
          weight: 3,
        })

        polygon.bindPopup(createPasturePopup(pasture, ocupacao))
        polygon.on("click", () => setSelectedPasture(pasture))
        drawnItemsRef.current.addLayer(polygon)

        const lats = coordinates.map((c) => c[0])
        const lngs = coordinates.map((c) => c[1])
        const centerLat = lats.reduce((s, l) => s + l, 0) / lats.length
        const centerLng = lngs.reduce((s, l) => s + l, 0) / lngs.length

        const label = window.L.marker([centerLat, centerLng], {
          icon: window.L.divIcon({
            className: "pasture-label",
            html: createPastureLabel(pasture, ocupacao, pastureColor),
            iconSize: [80, 50],
            iconAnchor: [40, 25],
          }),
        })

        drawnItemsRef.current.addLayer(label)
      }
    })
  }, [pastures, ocupacoes])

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

  const deletePasture = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir este pasto?")) return

    try {
      const { error } = await supabase.from("pastos").delete().eq("id", id)
      if (error) throw error

      setPastures(pastures.filter((p) => p.id !== id))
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
  const areaTotal = pastures.reduce((sum, p) => sum + p.area_hectares, 0)

  return (
    <div className="space-y-6">
      {/* Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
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
            <CardTitle className="text-sm font-medium">Area Total</CardTitle>
            <Layers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{areaTotal.toFixed(1)} ha</div>
            <p className="text-xs text-muted-foreground">{pastures.length} pastos</p>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Animais nos Pastos</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalAnimais}</div>
            <p className="text-xs text-muted-foreground">{pastosOcupados} pastos ocupados</p>
          </CardContent>
        </Card>

        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Lotacao Media</CardTitle>
            <Leaf className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {areaTotal > 0 ? (totalAnimais / areaTotal).toFixed(2) : "0"} cab/ha
            </div>
            <p className="text-xs text-muted-foreground">Capacidade de suporte</p>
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
              <CardTitle className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Satellite className="h-5 w-5" />
                  Mapeamento de Pastos
                </div>
                <div className="flex gap-2">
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
                    <Navigation className="h-4 w-4" />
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
                    placeholder="Coordenadas (ex.: -15.78, -47.92) ou cidade, estado"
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
                A busca de locais usa dados do OpenStreetMap.
              </p>
              {mapSearchError && (
                <p id="pasture-map-search-error" role="alert" className="mb-3 text-sm text-destructive">
                  {mapSearchError}
                </p>
              )}
              <div className="relative">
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
                <CardTitle className="text-base">{selectedPasture.nome}</CardTitle>
                <CardDescription>{selectedPasture.area_hectares.toFixed(2)} hectares</CardDescription>
              </CardHeader>
              <CardContent>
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
