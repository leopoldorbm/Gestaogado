"use client"

import { useId, useRef, useState } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { parseCoordinate, type CoordinateAxis, type FarmLocationFormValue } from "@/lib/farm-location"

const ESTADOS_BRASILEIROS = [
  { uf: "AC", nome: "Acre" },
  { uf: "AL", nome: "Alagoas" },
  { uf: "AP", nome: "Amapá" },
  { uf: "AM", nome: "Amazonas" },
  { uf: "BA", nome: "Bahia" },
  { uf: "CE", nome: "Ceará" },
  { uf: "DF", nome: "Distrito Federal" },
  { uf: "ES", nome: "Espírito Santo" },
  { uf: "GO", nome: "Goiás" },
  { uf: "MA", nome: "Maranhão" },
  { uf: "MT", nome: "Mato Grosso" },
  { uf: "MS", nome: "Mato Grosso do Sul" },
  { uf: "MG", nome: "Minas Gerais" },
  { uf: "PA", nome: "Pará" },
  { uf: "PB", nome: "Paraíba" },
  { uf: "PR", nome: "Paraná" },
  { uf: "PE", nome: "Pernambuco" },
  { uf: "PI", nome: "Piauí" },
  { uf: "RJ", nome: "Rio de Janeiro" },
  { uf: "RN", nome: "Rio Grande do Norte" },
  { uf: "RS", nome: "Rio Grande do Sul" },
  { uf: "RO", nome: "Rondônia" },
  { uf: "RR", nome: "Roraima" },
  { uf: "SC", nome: "Santa Catarina" },
  { uf: "SP", nome: "São Paulo" },
  { uf: "SE", nome: "Sergipe" },
  { uf: "TO", nome: "Tocantins" },
]

interface Municipio {
  id: number
  nome: string
}

interface FarmLocationFieldsProps {
  value: FarmLocationFormValue
  onChange: (value: FarmLocationFormValue) => void
}

export function FarmLocationFields({ value, onChange }: FarmLocationFieldsProps) {
  const id = useId()
  const requestId = useRef(0)
  const [municipios, setMunicipios] = useState<Municipio[]>([])
  const [loadingMunicipios, setLoadingMunicipios] = useState(false)
  const [municipioError, setMunicipioError] = useState<string | null>(null)

  const loadMunicipios = async (uf: string) => {
    const currentRequest = ++requestId.current
    setLoadingMunicipios(true)
    setMunicipioError(null)
    setMunicipios([])

    try {
      const response = await fetch(
        `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`,
      )
      if (!response.ok) throw new Error("Não foi possível carregar os municípios")

      const data = (await response.json()) as Municipio[]
      if (currentRequest === requestId.current) setMunicipios(data)
    } catch {
      if (currentRequest === requestId.current) {
        setMunicipioError("Não foi possível carregar a lista. Você ainda pode digitar a cidade.")
      }
    } finally {
      if (currentRequest === requestId.current) setLoadingMunicipios(false)
    }
  }

  const handleStateChange = (selectedState: string) => {
    requestId.current += 1
    setLoadingMunicipios(false)
    const estado = selectedState === "none" ? "" : selectedState
    onChange({ ...value, estado, cidade: "" })
    setMunicipios([])
    setMunicipioError(null)

    if (estado) void loadMunicipios(estado)
  }

  const handleOutsideBrazilChange = (checked: boolean) => {
    requestId.current += 1
    setLoadingMunicipios(false)
    setMunicipios([])
    setMunicipioError(null)
    onChange({
      ...value,
      fora_do_brasil: checked,
      estado: checked ? "" : value.estado,
      cidade: checked ? "" : value.cidade,
    })
  }

  return (
    <section className="space-y-4 rounded-lg border p-4" aria-labelledby={`${id}-heading`}>
      <div>
        <h3 id={`${id}-heading`} className="font-medium">Localização da fazenda</h3>
        <p className="text-sm text-muted-foreground">Use as coordenadas ou a cidade para posicionar o mapa.</p>
      </div>

      <div className="flex items-start gap-3">
        <Checkbox
          id={`${id}-outside-brazil`}
          checked={value.fora_do_brasil}
          onCheckedChange={(checked) => handleOutsideBrazilChange(checked === true)}
        />
        <div className="grid gap-1">
          <Label htmlFor={`${id}-outside-brazil`}>A fazenda fica fora do Brasil</Label>
          <p className="text-sm text-muted-foreground">Para fazendas no exterior, informe as coordenadas abaixo.</p>
        </div>
      </div>

      {!value.fora_do_brasil && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${id}-state`}>Estado</Label>
            <Select value={value.estado || "none"} onValueChange={handleStateChange}>
              <SelectTrigger id={`${id}-state`} className="w-full">
                <SelectValue placeholder="Selecione o estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Estados do Brasil</SelectLabel>
                  <SelectItem value="none">Selecione o estado</SelectItem>
                  {ESTADOS_BRASILEIROS.map((estado) => (
                    <SelectItem key={estado.uf} value={estado.uf}>
                      {estado.nome} ({estado.uf})
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`${id}-city`}>Cidade</Label>
            <Input
              id={`${id}-city`}
              list={`${id}-municipios`}
              value={value.cidade}
              onChange={(event) => onChange({ ...value, cidade: event.target.value })}
              placeholder={value.estado ? "Digite uma cidade" : "Selecione o estado primeiro"}
              autoComplete="address-level2"
            />
            <datalist id={`${id}-municipios`}>
              {municipios.map((municipio) => (
                <option key={municipio.id} value={municipio.nome} />
              ))}
            </datalist>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {loadingMunicipios
                ? "Carregando cidades do estado selecionado…"
                : municipioError || (value.estado ? "Escolha uma sugestão ou digite a cidade." : "")}
            </p>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div>
          <Label>Coordenadas</Label>
          <p className="text-sm text-muted-foreground">
            Informe em graus decimais ou graus, minutos e segundos. O formato é identificado automaticamente.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(["latitude", "longitude"] as const).map((axis: CoordinateAxis) => {
            const fieldId = `${id}-${axis}`
            const input = value[axis]
            const parsed = input.trim() ? parseCoordinate(input, axis) : null
            const formatText = parsed?.ok
              ? parsed.format === "decimal" ? "Formato identificado: graus decimais" : "Formato identificado: graus, minutos e segundos"
              : input.trim() ? "Formato não reconhecido para esta coordenada" : ""

            return (
              <div key={axis} className="space-y-2">
                <Label htmlFor={fieldId}>{axis === "latitude" ? "Latitude" : "Longitude"}</Label>
                <Input
                  id={fieldId}
                  type="text"
                  inputMode="decimal"
                  value={input}
                  onChange={(event) => onChange({ ...value, [axis]: event.target.value })}
                  placeholder={axis === "latitude" ? "-15,7801 ou 15° 46' 48\" S" : "-47,9292 ou 47° 55' 45\" W"}
                  autoComplete="off"
                  aria-describedby={`${fieldId}-format`}
                  aria-invalid={input.trim() !== "" && !parsed?.ok}
                />
                <p id={`${fieldId}-format`} className="text-xs text-muted-foreground" aria-live="polite">
                  {formatText}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
