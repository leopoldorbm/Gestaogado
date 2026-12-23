"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Checkbox } from "@/components/ui/checkbox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Scale,
  Users,
  CheckCircle,
  Plus,
  ArrowLeft,
  Activity,
  Zap,
  Calendar,
  AlertTriangle,
  Gamepad2,
} from "lucide-react"
import { useScaleConnection } from "@/contexts/scale-connection-context"
import { ARC968_CONTROLS, getArc968ActionLabel, useArc968Buttons } from "@/contexts/arc968-button-context"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface Session {
  id: string
  nome_sessao: string
  tipo_manejo: string
  descricao_manejo?: string
  data_sessao: string
  hora_inicio?: string
  status: "ativa" | "finalizada" | "cancelada"
  observacoes?: string
}

interface SessionAnimal {
  id: string
  idv: string
  ide?: string
  sexo: "M" | "F" | "N/I"
  peso_registrado: number
  hora_registro: string
  observacoes_animal?: string
  classificacao?: string
  procedimentos_realizados?: string[]
  medicamentos_aplicados?: string[]
}

interface ActiveSessionDashboardProps {
  session: Session
  onFinishSession: () => void
  onBackToSessions: () => void
}

export function ActiveSessionDashboard({ session, onFinishSession, onBackToSessions }: ActiveSessionDashboardProps) {
  const [sessionAnimals, setSessionAnimals] = useState<SessionAnimal[]>([])
  const [lastRecordedReadingKey, setLastRecordedReadingKey] = useState<string | null>(null)
  const [sessionStartTime] = useState(new Date())
  const [manualEntry, setManualEntry] = useState({
    idv: "",
    ide: "",
    peso: "",
    observacoes: "",
  })
  const [pendingClassification, setPendingClassification] = useState("")
  const [pendingControlId, setPendingControlId] = useState<string | null>(null)
  const [isSavingAnimal, setIsSavingAnimal] = useState(false)
  const [arc968Feedback, setArc968Feedback] = useState("Identifique o animal e selecione uma classificação ou use a botoeira configurada.")
  const { activeProfile, classifications } = useArc968Buttons()

  const [specialSituations, setSpecialSituations] = useState({
    brincosPerdidos: false,
    idvIlegivel: false,
  })

  const {
    isConnected: scaleConnected,
    connectionStatus,
    liveWeight,
    lastReadingTime,
    receivedData,
    connectToScale,
  } = useScaleConnection()

  const liveReadingKey = receivedData ? `${receivedData.id}:${receivedData.timestamp}` : null
  const hasAnimalIdentifier = Boolean(
    manualEntry.idv.trim() ||
      manualEntry.ide.trim() ||
      receivedData?.visualId?.trim() ||
      receivedData?.electronicId?.trim(),
  )

  useEffect(() => {
    let previousPressed = new Set<string>()
    const readButtons = () => {
      const gamepad = Array.from(navigator.getGamepads?.() ?? []).find(
        (device) => device?.connected && (!activeProfile.gamepadId || device.id === activeProfile.gamepadId),
      )
      if (!gamepad) {
        previousPressed = new Set()
        return
      }

      const pressedNow = new Set<string>()
      for (const control of ARC968_CONTROLS) {
        const button = gamepad.buttons[control.gamepadIndex]
        const isPressed = button?.pressed || (button?.value ?? 0) >= 0.5
        if (!isPressed) continue
        pressedNow.add(control.id)
        if (previousPressed.has(control.id)) continue

        const action = activeProfile.mappings[control.id]
        if (!action) {
          setArc968Feedback(`${control.label} pressionado. Nenhuma classificação está mapeada para este botão.`)
        } else if (hasAnimalIdentifier) {
          setPendingClassification(action)
          setPendingControlId(control.id)
          setArc968Feedback(`${getArc968ActionLabel(action, classifications)} selecionada por ${control.label}.`)
        } else {
          setArc968Feedback(`${control.label} pressionado. Identifique o animal para aplicar a classificação.`)
        }
      }
      previousPressed = pressedNow
    }

    readButtons()
    const intervalId = window.setInterval(readButtons, 100)
    return () => window.clearInterval(intervalId)
  }, [activeProfile, classifications, hasAnimalIdentifier])

  const addAnimalManually = async () => {
    const liveReading = scaleConnected ? receivedData : null
    const weight = liveReading?.weight ?? Number.parseFloat(manualEntry.peso)
    const finalIdv = manualEntry.idv.trim() || liveReading?.visualId?.trim() || ""
    const finalIde = manualEntry.ide.trim() || liveReading?.electronicId?.trim() || ""
    const hasSpecialSituation = specialSituations.brincosPerdidos || specialSituations.idvIlegivel

    if (liveReading && !liveReading.stable) {
      alert("Aguarde a estabilização do peso antes de confirmar a pesagem.")
      return
    }

    if (!finalIdv && !finalIde && !hasSpecialSituation) {
      alert("Informe o IDV ou IDE antes de registrar a pesagem.")
      return
    }

    if (!Number.isFinite(weight) || weight <= 0) {
      alert("Informe um peso válido maior que zero.")
      return
    }

    if (liveReading && liveReadingKey && liveReadingKey === lastRecordedReadingKey) {
      alert("Esta leitura já foi registrada nesta sessão.")
      return
    }

    let recordedIdv = finalIdv
    let observacoes = manualEntry.observacoes || (liveReading ? "Pesagem recebida do conector local" : "Registro manual")

    if (specialSituations.brincosPerdidos) {
      recordedIdv = `SEM_BRINCO_${Date.now()}`
      observacoes += " - Animal sem brinco eletrônico"
    }

    if (specialSituations.idvIlegivel && !recordedIdv) {
      recordedIdv = `IDV_ILEGIVEL_${Date.now()}`
      observacoes += " - IDV ilegível/borrado"
    }

    const newAnimal: SessionAnimal = {
      id: crypto.randomUUID(),
      idv: recordedIdv || "Não informado",
      ide: finalIde || undefined,
      sexo: "N/I",
      peso_registrado: weight,
      hora_registro: new Date().toLocaleTimeString("pt-BR"),
      observacoes_animal: observacoes,
      classificacao: pendingClassification ? getArc968ActionLabel(pendingClassification, classifications) : undefined,
    }

    if (pendingClassification) {
      const sessionName = session.nome_sessao.trim()
      if (!sessionName || sessionName.length > 120 || !session.id.trim() || session.id.length > 120) {
        alert("A sessão precisa ter um nome e um identificador válidos para gravar a classificação.")
        return
      }

      setIsSavingAnimal(true)
      try {
        const supabase = createClient()
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData.user) {
          setArc968Feedback("Entre na sua conta para gravar classificações ARC-968.")
          alert("Entre na sua conta para salvar a classificação no Supabase.")
          return
        }

        const { error } = await supabase.from("arc968_session_classifications").insert({
          user_id: authData.user.id,
          session_id: session.id,
          session_name: sessionName,
          record_id: newAnimal.id,
          animal_idv: finalIdv || null,
          animal_ide: finalIde || null,
          weight,
          classification: getArc968ActionLabel(pendingClassification, classifications),
          profile_name: activeProfile.name,
          control_id: pendingControlId,
        })
        if (error) {
          setArc968Feedback("Não foi possível gravar a classificação. Tente novamente.")
          alert("Não foi possível salvar a classificação no Supabase. O animal não foi adicionado.")
          return
        }
      } catch {
        setArc968Feedback("Não foi possível gravar a classificação. Tente novamente.")
        alert("Não foi possível salvar a classificação no Supabase. O animal não foi adicionado.")
        return
      } finally {
        setIsSavingAnimal(false)
      }
    }

    setSessionAnimals((prev) => [newAnimal, ...prev])
    if (liveReading && liveReadingKey) setLastRecordedReadingKey(liveReadingKey)
    setManualEntry({ idv: "", ide: "", peso: "", observacoes: "" })
    setPendingClassification("")
    setPendingControlId(null)
    setArc968Feedback("Identifique o próximo animal para usar as botoeiras.")
    setSpecialSituations({ brincosPerdidos: false, idvIlegivel: false })
  }

  const removeAnimal = async (animalId: string) => {
    const animal = sessionAnimals.find((item) => item.id === animalId)
    if (!animal) return

    if (animal.classificacao) {
      try {
        const supabase = createClient()
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData.user) {
          alert("Entre na sua conta para remover a classificação salva.")
          return
        }

        const { count, error } = await supabase
          .from("arc968_session_classifications")
          .delete({ count: "exact" })
          .eq("user_id", authData.user.id)
          .eq("session_id", session.id)
          .eq("record_id", animalId)

        if (error || count === null || count < 1) {
          alert("Não foi possível confirmar a remoção da classificação salva. Tente novamente.")
          return
        }
      } catch {
        alert("Não foi possível remover a classificação salva. Tente novamente.")
        return
      }
    }

    setSessionAnimals((prev) => prev.filter((item) => item.id !== animalId))
  }

  const finishSession = () => {
    if (sessionAnimals.length === 0) {
      alert("Adicione pelo menos um animal antes de finalizar a sessão")
      return
    }

    const confirmed = confirm(
      `Finalizar sessão "${session.nome_sessao}" com ${sessionAnimals.length} animais registrados?`,
    )
    if (confirmed) {
      console.log("[v0] Finalizing session:", {
        session,
        animals: sessionAnimals,
        duration: new Date().getTime() - sessionStartTime.getTime(),
      })

      onFinishSession()
    }
  }

  const getSessionDuration = () => {
    const now = new Date()
    const diff = now.getTime() - sessionStartTime.getTime()
    const hours = Math.floor(diff / (1000 * 60 * 60))
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
    return `${hours}h ${minutes}m`
  }

  const calculateStats = () => {
    const total = sessionAnimals.length
    const machos = sessionAnimals.filter((a) => a.sexo === "M").length
    const femeas = sessionAnimals.filter((a) => a.sexo === "F").length
    const pesoMedio = total > 0 ? sessionAnimals.reduce((sum, a) => sum + a.peso_registrado, 0) / total : 0

    return { total, machos, femeas, pesoMedio }
  }

  const stats = calculateStats()


  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" onClick={onBackToSessions}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Voltar
          </Button>
          <div>
            <h2 className="text-2xl font-bold text-green-600">Sessão Ativa</h2>
            <p className="text-muted-foreground">{session.nome_sessao}</p>
          </div>
        </div>
      </div>

      <Alert>
        <AlertDescription>
          Com uma conta autenticada, as classificações feitas com a ARC-968 são salvas no Supabase. Os demais dados da sessão continuam temporários nesta tela, e a conexão física da XR5000 depende do conector local.
        </AlertDescription>
      </Alert>

      <Card className="border-2 border-green-200 bg-green-50/50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-green-700">
            <Scale className="h-5 w-5" />
            Captura de Pesagem
          </CardTitle>
          <CardDescription>
            {scaleConnected
              ? "Revise os identificadores e confirme cada leitura estável antes de adicioná-la à sessão."
              : "O conector local ainda não está ativo. Você pode registrar uma pesagem manualmente."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="current-idv" className="text-sm font-medium">
                    IDV (Marca a Fogo) *
                  </Label>
                  <Input
                    id="current-idv"
                    value={manualEntry.idv || (scaleConnected ? receivedData?.visualId || "" : "")}
                    onChange={(e) => setManualEntry((prev) => ({ ...prev, idv: e.target.value }))}
                    placeholder="123"
                    className="text-lg font-semibold"
                    disabled={specialSituations.idvIlegivel}
                  />
                </div>
                <div>
                  <Label htmlFor="current-ide" className="text-sm font-medium">
                    IDE (Brinco Eletrônico) *
                  </Label>
                  <Input
                    id="current-ide"
                    value={manualEntry.ide || (scaleConnected ? receivedData?.electronicId || "" : "")}
                    onChange={(e) => setManualEntry((prev) => ({ ...prev, ide: e.target.value }))}
                    placeholder="BR001234567890"
                    className="text-lg"
                    disabled={specialSituations.brincosPerdidos}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-4">
                <div>
                  <Label htmlFor="animal-classification">Classificação do animal</Label>
                  <p className="text-sm leading-relaxed text-muted-foreground">Perfil ARC-968: {activeProfile.name}. A classificação é aplicada depois de informar um IDV ou IDE.</p>
                </div>
                <Select
                  value={pendingClassification || "none"}
                  disabled={!hasAnimalIdentifier}
                  onValueChange={(value) => {
                    const nextValue = value === "none" ? "" : value
                    setPendingClassification(nextValue)
                    setPendingControlId(null)
                    setArc968Feedback(nextValue ? `${getArc968ActionLabel(nextValue, classifications)} selecionada.` : "Nenhuma classificação selecionada.")
                  }}
                >
                  <SelectTrigger id="animal-classification" className="w-full" aria-label="Classificação do animal">
                    <SelectValue placeholder="Escolha uma classificação" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="none">Sem classificação</SelectItem>
                      {classifications.map((action) => <SelectItem key={action.value} value={action.value}>{action.label}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <div className="flex items-start gap-3 rounded-md border border-primary/30 bg-primary/5 px-3 py-3 text-sm leading-relaxed" role="status" aria-live="polite" aria-atomic="true">
                  <Gamepad2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="font-medium text-foreground">{arc968Feedback}</span>
                </div>
              </div>

              {!scaleConnected && (
                <div className="space-y-3 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-yellow-600" />
                    <Label className="text-sm font-medium text-yellow-800">Situações Especiais</Label>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="brinco-perdido"
                        checked={specialSituations.brincosPerdidos}
                        onCheckedChange={(checked) =>
                          setSpecialSituations((prev) => ({ ...prev, brincosPerdidos: !!checked }))
                        }
                      />
                      <Label htmlFor="brinco-perdido" className="text-sm text-yellow-700">
                        Animal perdeu o brinco eletrônico
                      </Label>
                    </div>

                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="idv-ilegivel"
                        checked={specialSituations.idvIlegivel}
                        onCheckedChange={(checked) =>
                          setSpecialSituations((prev) => ({ ...prev, idvIlegivel: !!checked }))
                        }
                      />
                      <Label htmlFor="idv-ilegivel" className="text-sm text-yellow-700">
                        IDV (marca a fogo) está borrado/ilegível
                      </Label>
                    </div>
                  </div>

                  {(specialSituations.brincosPerdidos || specialSituations.idvIlegivel) && (
                    <div className="text-xs text-yellow-600 mt-2">
                      <p>{specialSituations.brincosPerdidos && "• ID automático será gerado para animal sem brinco"}</p>
                      <p>{specialSituations.idvIlegivel && "• ID automático será gerado para IDV ilegível"}</p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <Label htmlFor="current-weight" className="text-sm font-medium">
                  Peso Atual (kg) *
                </Label>
                <Input
                  id="current-weight"
                  type="number"
                  value={scaleConnected ? receivedData?.weight ?? liveWeight ?? "" : manualEntry.peso}
                  onChange={(e) => !scaleConnected && setManualEntry((prev) => ({ ...prev, peso: e.target.value }))}
                  placeholder="450"
                  className="text-2xl font-bold text-green-600"
                  disabled={scaleConnected}
                />
              </div>

              {!scaleConnected && (
                <div>
                  <Label htmlFor="current-obs" className="text-sm font-medium">
                    Observações
                  </Label>
                  <Input
                    id="current-obs"
                    value={manualEntry.observacoes}
                    onChange={(e) => setManualEntry((prev) => ({ ...prev, observacoes: e.target.value }))}
                    placeholder="Observações sobre o animal"
                  />
                </div>
              )}

              <Button
                onClick={addAnimalManually}
                className="w-full bg-green-600 hover:bg-green-700"
                disabled={isSavingAnimal || (scaleConnected && (!receivedData?.stable || liveReadingKey === lastRecordedReadingKey))}
              >
                <Plus className="h-4 w-4 mr-2" />
                {isSavingAnimal ? "Salvando classificação…" : scaleConnected ? (liveReadingKey === lastRecordedReadingKey ? "Leitura já registrada" : "Confirmar pesagem ao vivo") : "Registrar pesagem manual"}
              </Button>
            </div>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Histórico e GMD</CardTitle>
                  <CardDescription>
                    O histórico real do animal será exibido quando a consulta ao cadastro estiver conectada.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">Sem histórico carregado para esta sessão.</p>
                </CardContent>
              </Card>

              <div className="flex items-center gap-2 rounded-lg border p-3">
                <div className="flex-1">
                  <p className="text-sm font-medium">Status do conector local</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant={scaleConnected ? "default" : "secondary"}>
                      {scaleConnected ? "Recebendo leituras" : "Aguardando conector"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{connectionStatus}</span>
                  </div>
                  {scaleConnected && receivedData && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Última leitura: {lastReadingTime || "—"} · {receivedData.stable ? "Estável" : "Instável"}
                    </p>
                  )}
                </div>
                {!scaleConnected && (
                  <Button size="sm" variant="outline" onClick={connectToScale}>
                    <Zap className="h-4 w-4 mr-1" />
                    Verificar
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Tipo de Manejo</p>
              <p className="font-semibold">{session.tipo_manejo}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Data/Hora Início</p>
              <p className="font-semibold">
                {new Date(session.data_sessao).toLocaleDateString("pt-BR")} -{" "}
                {sessionStartTime.toLocaleTimeString("pt-BR")}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Duração da Sessão</p>
              <p className="font-semibold">{getSessionDuration()}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-2xl font-bold">{stats.total}</p>
                <p className="text-sm text-muted-foreground">Total Animais</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-green-600" />
              <div>
                <p className="text-2xl font-bold">{stats.machos}</p>
                <p className="text-sm text-muted-foreground">Machos</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-pink-600" />
              <div>
                <p className="text-2xl font-bold">{stats.femeas}</p>
                <p className="text-sm text-muted-foreground">Fêmeas</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Animais Manejados ({sessionAnimals.length})
          </CardTitle>
          <CardDescription>
            {scaleConnected
              ? "Animais sendo registrados automaticamente pela balança"
              : "Lista de animais registrados manualmente"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sessionAnimals.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>Nenhum animal registrado ainda</p>
              <p className="text-sm">
                {scaleConnected ? "Aguardando leituras da balança..." : "Use o formulário acima para adicionar animais"}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>IDV</TableHead>
                  <TableHead>IDE</TableHead>
                  <TableHead>Sexo</TableHead>
                  <TableHead>Peso (kg)</TableHead>
                  <TableHead>Hora</TableHead>
                  <TableHead>Observações</TableHead>
                  <TableHead>Classificação</TableHead>
                  <TableHead>Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessionAnimals.map((animal) => (
                  <TableRow key={animal.id}>
                    <TableCell className="font-medium">{animal.idv}</TableCell>
                    <TableCell>{animal.ide || "-"}</TableCell>
                    <TableCell>
                      <Badge variant={animal.sexo === "M" ? "default" : "secondary"}>
                        {animal.sexo === "M" ? "Macho" : animal.sexo === "F" ? "Fêmea" : "Sexo não informado"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-semibold">{animal.peso_registrado}</TableCell>
                    <TableCell>{animal.hora_registro}</TableCell>
                    <TableCell className="max-w-xs truncate">{animal.observacoes_animal || "-"}</TableCell>
                    <TableCell>{animal.classificacao || "-"}</TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => removeAnimal(animal.id)}
                        className="text-red-600 hover:text-red-700"
                      >
                        Remover
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
