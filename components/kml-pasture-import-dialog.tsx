"use client"

import { useState, type ChangeEvent } from "react"
import { AlertCircle, Loader2, Trash2, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { parseKmlFiles, type ParsedKmlPasture } from "@/lib/kml-import"

export type StagedKmlPasture = ParsedKmlPasture

interface KmlPastureImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  canImport: boolean
  isSaving: boolean
  onImport: (pastures: StagedKmlPasture[]) => Promise<void>
}

export default function KmlPastureImportDialog({
  open,
  onOpenChange,
  canImport,
  isSaving,
  onImport,
}: KmlPastureImportDialogProps) {
  const [pastures, setPastures] = useState<StagedKmlPasture[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && (isProcessing || isSaving)) return
    onOpenChange(nextOpen)
    if (!nextOpen) {
      setPastures([])
      setError(null)
    }
  }

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ""
    if (!files.length) return

    setError(null)
    setPastures([])
    setIsProcessing(true)
    try {
      setPastures(await parseKmlFiles(files))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível ler os arquivos selecionados.")
    } finally {
      setIsProcessing(false)
    }
  }

  const handleImport = async () => {
    if (!canImport || pastures.length === 0 || isSaving) return
    setError(null)
    try {
      await onImport(pastures)
      handleOpenChange(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar os pastos.")
    }
  }

  const totalArea = pastures.reduce((total, pasture) => total + pasture.areaHectares, 0)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar pastos de KML ou KMZ</DialogTitle>
          <DialogDescription>
            Selecione até 10 arquivos. Os contornos externos serão convertidos em pastos; confira os nomes e as áreas antes de importar. Recortes internos não são trazidos.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="kml-pasture-files">Arquivos de mapa</Label>
            <Input
              id="kml-pasture-files"
              type="file"
              accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz"
              multiple
              onChange={handleFiles}
              disabled={isProcessing || isSaving || !canImport}
              aria-describedby="kml-pasture-file-help"
            />
            <p id="kml-pasture-file-help" className="text-sm text-muted-foreground">
              KML até 8 MB ou KMZ até 15 MB (KML interno até 8 MB); até 25 MB no total.
            </p>
          </div>

          {!canImport && (
            <p role="alert" className="text-sm text-destructive">
              Selecione uma fazenda antes de importar os pastos.
            </p>
          )}

          {isProcessing && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Lendo e validando os polígonos…
            </p>
          )}

          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          {pastures.length > 0 && (
            <section aria-label="Pastos encontrados" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">
                  {pastures.length} {pastures.length === 1 ? "pasto encontrado" : "pastos encontrados"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Área total: {totalArea.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha
                </p>
              </div>

              <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
                {pastures.map((pasture) => (
                  <li key={pasture.id} className="flex items-start gap-3 rounded-md border p-3">
                    <div className="min-w-0 flex-1">
                      <Label htmlFor={`kml-pasture-name-${pasture.id}`}>Nome do pasto</Label>
                      <Input
                        id={`kml-pasture-name-${pasture.id}`}
                        className="mt-1"
                        value={pasture.name}
                        maxLength={100}
                        onChange={(event) => {
                          const name = event.target.value
                          setPastures((current) =>
                            current.map((item) => (item.id === pasture.id ? { ...item, name } : item)),
                          )
                        }}
                      />
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {pasture.sourceFile} · {pasture.areaHectares.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-5 shrink-0"
                      aria-label={`Remover ${pasture.name || "pasto"} da importação`}
                      onClick={() => setPastures((current) => current.filter((item) => item.id !== pasture.id))}
                      disabled={isSaving}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={isProcessing || isSaving}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleImport}
            disabled={!canImport || pastures.length === 0 || isProcessing || isSaving}
          >
            {isSaving ? (
              <Loader2 className="size-4 animate-spin" data-icon="inline-start" aria-hidden="true" />
            ) : (
              <Upload className="size-4" data-icon="inline-start" aria-hidden="true" />
            )}
            {isSaving ? "Importando…" : `Importar ${pastures.length || "pastos"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
