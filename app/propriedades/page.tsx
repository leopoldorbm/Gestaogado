"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Plus, Pencil, Trash2, Building2, MapPin, Calendar, Loader2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useFarm } from "@/contexts/farm-context"
import { FarmLocationFields } from "@/components/farm-location-fields"
import { sumHectares } from "@/lib/pasture-area"
import {
  normalizeFarmLocation,
  type FarmLocationFormValue,
} from "@/lib/farm-location"

interface Fazenda {
  id: string
  nome: string
  localizacao: string | null
  cidade: string | null
  estado: string | null
  fora_do_brasil: boolean
  latitude: number | null
  longitude: number | null
  area_total: number | null
  created_at: string
  user_id: string
}

const EMPTY_FARM_LOCATION: FarmLocationFormValue = {
  cidade: "",
  estado: "",
  fora_do_brasil: false,
  latitude: "",
  longitude: "",
}

export default function PropriedadesPage() {
  const {
    selectedFarmIds,
    setFazendas,
    setSelectedFarms,
    pendingFarmAction,
    setPendingFarmAction,
  } = useFarm()
  const [propriedades, setPropriedades] = useState<Fazenda[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [editingFazenda, setEditingFazenda] = useState<Fazenda | null>(null)
  const [fazendaToDelete, setFazendaToDelete] = useState<Fazenda | null>(null)
  
  const [formData, setFormData] = useState({
    nome: "",
    localizacao: "",
    location: EMPTY_FARM_LOCATION,
  })
  const [locationError, setLocationError] = useState<string | null>(null)

  const supabase = createClient()

  const loadPropriedades = useCallback(async () => {
    setLoading(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { data, error } = await supabase
        .from("fazendas")
        .select("*")
        .eq("user_id", user.id)
        .order("nome")

      if (error) throw error

      const farms = data || []
      const farmIds = farms.map((farm) => farm.id)
      let pastures: Array<{ fazenda_id: string; area_hectares: number | string | null }> = []

      if (farmIds.length > 0) {
        const { data: pastureRows, error: pastureError } = await supabase
          .from("pastos")
          .select("fazenda_id, area_hectares")
          .in("fazenda_id", farmIds)
        if (pastureError) throw pastureError
        pastures = pastureRows || []
      }

      const areasByFarm = new Map<string, Array<{ area_hectares: number | string | null }>>()
      pastures.forEach((pasture) => {
        const areas = areasByFarm.get(pasture.fazenda_id) || []
        areas.push({ area_hectares: pasture.area_hectares })
        areasByFarm.set(pasture.fazenda_id, areas)
      })

      const farmsWithCalculatedArea = farms.map((farm) => ({
        ...farm,
        area_total: sumHectares(areasByFarm.get(farm.id) || []),
      }))
      setPropriedades(farmsWithCalculatedArea)
      setFazendas(farmsWithCalculatedArea)
    } catch (error) {
      console.error("Erro ao carregar propriedades:", error)
    } finally {
      setLoading(false)
    }
  }, [setFazendas, supabase])

  useEffect(() => {
    void loadPropriedades()
  }, [loadPropriedades])

  const handleOpenDialog = (fazenda?: Fazenda) => {
    if (fazenda) {
      setEditingFazenda(fazenda)
      setFormData({
        nome: fazenda.nome,
        localizacao: fazenda.localizacao || "",
        location: {
          cidade: fazenda.cidade || "",
          estado: fazenda.estado || "",
          fora_do_brasil: fazenda.fora_do_brasil || false,
          latitude: fazenda.latitude?.toString() || "",
          longitude: fazenda.longitude?.toString() || "",
        },
      })
    } else {
      setEditingFazenda(null)
      setFormData({ nome: "", localizacao: "", location: EMPTY_FARM_LOCATION })
    }
    setLocationError(null)
    setIsDialogOpen(true)
  }

  useEffect(() => {
    if (loading || !pendingFarmAction) return

    if (pendingFarmAction.type === "create") {
      handleOpenDialog()
    } else {
      const farmToEdit = propriedades.find((fazenda) => fazenda.id === pendingFarmAction.farmId)
      if (farmToEdit) handleOpenDialog(farmToEdit)
    }

    setPendingFarmAction(null)
  }, [loading, propriedades, pendingFarmAction, setPendingFarmAction])

  const handleSave = async () => {
    if (!formData.nome.trim()) return

    const locationResult = normalizeFarmLocation(formData.location)
    if (!locationResult.ok) {
      setLocationError(locationResult.error)
      return
    }

    setLocationError(null)
    setSaving(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const fazendaData = {
        nome: formData.nome.trim(),
        localizacao: formData.localizacao.trim() || null,
        ...locationResult.data,
        user_id: user.id,
      }

      if (editingFazenda) {
        const { error } = await supabase
          .from("fazendas")
          .update(fazendaData)
          .eq("id", editingFazenda.id)

        if (error) throw error
      } else {
        const { error } = await supabase
          .from("fazendas")
          .insert(fazendaData)

        if (error) throw error
      }

      await loadPropriedades()
      setIsDialogOpen(false)
    } catch (error) {
      console.error("Erro ao salvar propriedade:", error)
      alert("Erro ao salvar propriedade. Tente novamente.")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!fazendaToDelete) return

    setSaving(true)
    try {
      const { error } = await supabase
        .from("fazendas")
        .delete()
        .eq("id", fazendaToDelete.id)

      if (error) throw error

      await loadPropriedades()
      if (selectedFarmIds?.includes(fazendaToDelete.id)) {
        const remainingFarmIds = selectedFarmIds.filter((farmId) => farmId !== fazendaToDelete.id)
        setSelectedFarms(remainingFarmIds.length > 0 ? remainingFarmIds : null)
      }
      setIsDeleteDialogOpen(false)
      setFazendaToDelete(null)
    } catch (error) {
      console.error("Erro ao excluir propriedade:", error)
      alert("Erro ao excluir propriedade. Verifique se nao ha dados vinculados.")
    } finally {
      setSaving(false)
    }
  }

  const openDeleteDialog = (fazenda: Fazenda) => {
    setFazendaToDelete(fazenda)
    setIsDeleteDialogOpen(true)
  }

  if (loading) {
    return (
      <div className="flex-1 w-full flex flex-col gap-6 p-6">
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 w-full flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Gerenciamento de Propriedades</h1>
          <p className="text-muted-foreground">
            Cadastre, edite ou remova suas fazendas e propriedades rurais
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => handleOpenDialog()}>
              <Plus className="h-4 w-4 mr-2" />
              Nova Propriedade
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingFazenda ? "Editar Propriedade" : "Nova Propriedade"}
              </DialogTitle>
              <DialogDescription>
                {editingFazenda
                  ? "Atualize os dados da propriedade"
                  : "Preencha os dados para cadastrar uma nova propriedade"}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="nome">Nome da Propriedade *</Label>
                <Input
                  id="nome"
                  value={formData.nome}
                  onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                  placeholder="Ex: Fazenda Santa Maria"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="localizacao">Localizacao</Label>
                <Textarea
                  id="localizacao"
                  value={formData.localizacao}
                  onChange={(e) => setFormData({ ...formData, localizacao: e.target.value })}
                  placeholder="Ex: Rodovia BR-101, Km 45 - Municipio/UF"
                  rows={2}
                />
              </div>
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="text-sm font-medium">Área total calculada</p>
                <p className="mt-1 text-lg font-semibold">
                  {editingFazenda
                    ? `${(editingFazenda.area_total || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha`
                    : "Será calculada após mapear os pastos"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Soma das áreas dos pastos cadastrados nesta propriedade.
                </p>
              </div>
              <FarmLocationFields
                value={formData.location}
                onChange={(location) => {
                  setFormData((current) => ({ ...current, location }))
                  setLocationError(null)
                }}
              />
              {locationError && (
                <p role="alert" className="text-sm text-destructive">{locationError}</p>
              )}
            </div>
            <DialogFooter>
              <DialogClose
                className="inline-flex h-9 items-center justify-center rounded-md border bg-background px-4 py-2 text-sm font-medium shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancelar
              </DialogClose>
              <Button onClick={handleSave} disabled={saving || !formData.nome.trim()}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editingFazenda ? "Salvar Alteracoes" : "Cadastrar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {propriedades.length === 0 ? (
        <Card className="hover:shadow-lg transition-shadow">
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Building2 className="h-16 w-16 text-muted-foreground/50 mb-4" />
            <h3 className="text-xl font-semibold mb-2">Nenhuma propriedade cadastrada</h3>
            <p className="text-muted-foreground text-center mb-6">
              Cadastre sua primeira propriedade para comecar a gerenciar seu rebanho
            </p>
            <Button onClick={() => handleOpenDialog()}>
              <Plus className="h-4 w-4 mr-2" />
              Cadastrar Propriedade
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {propriedades.map((fazenda) => (
            <Card key={fazenda.id} className="hover:shadow-lg transition-shadow">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-primary/10 rounded-lg">
                      <Building2 className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <CardTitle className="text-lg">{fazenda.nome}</CardTitle>
                      {fazenda.area_total !== null && (
                        <Badge variant="secondary" className="mt-1">
                          {fazenda.area_total.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha calculados
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleOpenDialog(fazenda)}
                      className="h-8 w-8 bg-transparent"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openDeleteDialog(fazenda)}
                      className="h-8 w-8 text-destructive hover:text-destructive bg-transparent"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {fazenda.localizacao && (
                  <div className="flex items-start gap-2 text-sm text-muted-foreground mb-2">
                    <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>{fazenda.localizacao}</span>
                  </div>
                )}
                {(fazenda.cidade || fazenda.estado || fazenda.fora_do_brasil) && (
                  <div className="flex items-start gap-2 text-sm text-muted-foreground mb-2">
                    <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
                    <span>
                      {fazenda.fora_do_brasil
                        ? "Fora do Brasil"
                        : [fazenda.cidade, fazenda.estado].filter(Boolean).join(", ")}
                    </span>
                  </div>
                )}
                {fazenda.latitude !== null && fazenda.longitude !== null && (
                  <p className="mb-2 pl-6 text-xs text-muted-foreground">
                    {fazenda.latitude}, {fazenda.longitude}
                  </p>
                )}
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Calendar className="h-4 w-4" />
                  <span>
                    Cadastrada em {new Date(fazenda.created_at).toLocaleDateString("pt-BR")}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Propriedade</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir a propriedade &quot;{fazendaToDelete?.nome}&quot;?
              Esta acao nao pode ser desfeita e todos os dados vinculados serao removidos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
