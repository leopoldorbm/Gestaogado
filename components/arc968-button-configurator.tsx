"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { cn } from "@/lib/utils"
import { AlertTriangle, ArrowLeft, Gamepad2, Plus, Save, Usb } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ARC968_CONTROLS, useArc968Buttons } from "@/contexts/arc968-button-context"

export function Arc968ButtonConfigurator() {
  const {
    profiles,
    classifications,
    activeProfile,
    activeProfileId,
    isAuthenticated,
    isLoading: isProfilesLoading,
    loadError,
    selectProfile,
    createProfile,
    createClassification,
    updateProfile,
    saveActiveProfile,
  } = useArc968Buttons()
  const [newProfileName, setNewProfileName] = useState("")
  const [newClassificationName, setNewClassificationName] = useState("")
  const [isCreatingClassification, setIsCreatingClassification] = useState(false)
  const [classificationMessage, setClassificationMessage] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState("")
  const [gamepadName, setGamepadName] = useState("")
  const [gamepadConnected, setGamepadConnected] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [pressedControls, setPressedControls] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    const inspectGamepad = () => {
      const gamepad = Array.from(navigator.getGamepads?.() ?? []).find((item) => item?.connected)
      setGamepadConnected(Boolean(gamepad))
      setGamepadName(gamepad?.id ?? "")
      if (gamepad && !activeProfile.gamepadId) {
        updateProfile(activeProfile.id, { gamepadId: gamepad.id })
      }

      if (!isListening || !gamepad) {
        setPressedControls((current) => current.size === 0 ? current : new Set())
        return
      }

      const pressedNow = new Set<string>()
      for (const control of ARC968_CONTROLS) {
        if (gamepad.buttons[control.gamepadIndex]?.pressed) pressedNow.add(control.id)
      }
      setPressedControls((current) => {
        const unchanged = current.size === pressedNow.size && [...current].every((id) => pressedNow.has(id))
        return unchanged ? current : pressedNow
      })
    }

    inspectGamepad()
    const intervalId = window.setInterval(inspectGamepad, 120)
    window.addEventListener("gamepadconnected", inspectGamepad)
    window.addEventListener("gamepaddisconnected", inspectGamepad)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener("gamepadconnected", inspectGamepad)
      window.removeEventListener("gamepaddisconnected", inspectGamepad)
    }
  }, [activeProfile.gamepadId, activeProfile.id, isListening, updateProfile])

  const handleCreateProfile = () => {
    const name = newProfileName.trim()
    if (!name) return
    createProfile(name)
    setNewProfileName("")
    setSaveMessage("")
  }

  const handleCreateClassification = async () => {
    setIsCreatingClassification(true)
    setClassificationMessage("")
    try {
      await createClassification(newClassificationName)
      setNewClassificationName("")
      setClassificationMessage("Classificação adicionada às opções da botoeira.")
    } catch (error) {
      setClassificationMessage(error instanceof Error ? error.message : "Não foi possível salvar a classificação. Tente novamente.")
    } finally {
      setIsCreatingClassification(false)
    }
  }

  const handleSaveProfile = async () => {
    setIsSaving(true)
    setSaveMessage("")
    try {
      await saveActiveProfile()
      setSaveMessage("Perfil salvo no Supabase.")
    } catch {
      setSaveMessage(
        isAuthenticated
          ? "Não foi possível salvar o perfil. Confira sua conexão e tente novamente."
          : "Entre na sua conta para salvar os perfis ARC-968.",
      )
    } finally {
      setIsSaving(false)
    }
  }

  const updateMapping = (controlId: string, action: string) => {
    const mappings = { ...activeProfile.mappings }
    if (action === "none") delete mappings[controlId]
    else mappings[controlId] = action
    updateProfile(activeProfile.id, { mappings })
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="outline" size="sm" asChild>
          <Link href="/configuracoes/hardware">
            <ArrowLeft data-icon="inline-start" />
            Hardware
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance">Botoeiras ARC-968</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">Associe cada entrada física a uma classificação usada no curral.</p>
        </div>
      </div>

      {(loadError || (!isProfilesLoading && !isAuthenticated) || isProfilesLoading) && (
        <Alert>
          <AlertTriangle />
          <AlertDescription>
            {loadError
              ? "Não foi possível carregar seus perfis e classificações. Verifique a conexão e atualize a página."
              : isProfilesLoading
                ? "Carregando perfis e classificações salvos…"
                : "Entre na sua conta para sincronizar os perfis e salvá-los no Supabase."}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Mapeamento das entradas</CardTitle>
            <CardDescription>Perfil ativo: {activeProfile.name}. A ARC-968 deve aparecer para o navegador como controle USB/gamepad.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-4">
              <div className="flex items-center gap-3">
                <Gamepad2 className="size-5 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium">{gamepadConnected ? gamepadName : "Nenhum controle detectado"}</p>
                  <p className="text-sm text-muted-foreground">{gamepadConnected ? "Controle USB disponível neste navegador" : "Conecte a placa e pressione um botão"}</p>
                </div>
              </div>
              <Badge variant={gamepadConnected ? "default" : "secondary"}>{gamepadConnected ? "Conectado" : "Aguardando"}</Badge>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="arc968-profile">Perfil de classificação</Label>
                <Select value={activeProfileId} onValueChange={selectProfile}>
                  <SelectTrigger id="arc968-profile" className="w-full" aria-label="Selecionar perfil">
                    <SelectValue placeholder="Selecione um perfil" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="arc968-new-profile">Criar perfil</Label>
                <div className="flex gap-2">
                  <Input id="arc968-new-profile" value={newProfileName} maxLength={80} onChange={(event) => setNewProfileName(event.target.value)} placeholder="Ex.: Veterinário" />
                  <Button type="button" variant="outline" onClick={handleCreateProfile} disabled={!newProfileName.trim()} aria-label="Criar perfil">
                    <Usb data-icon="inline-start" />
                    Criar
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-medium">Entradas da placa</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">Ative “Testar entradas” e pressione um controle para ver o aviso de entrada detectada.</p>
              </div>
              <Button type="button" variant={isListening ? "secondary" : "outline"} onClick={() => setIsListening((current) => !current)} disabled={!gamepadConnected}>
                <Gamepad2 data-icon="inline-start" />
                {isListening ? "Parar teste" : "Testar entradas"}
              </Button>
            </div>

            <div
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-md border px-3 py-3 text-sm leading-relaxed",
                isListening && pressedControls.size > 0
                  ? "border-primary bg-primary/5 text-foreground"
                  : "bg-muted/30 text-muted-foreground",
              )}
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              <Gamepad2 className={cn("size-5 shrink-0", isListening && pressedControls.size > 0 && "text-primary")} aria-hidden="true" />
              <span>
                {!gamepadConnected
                  ? "Conecte a ARC-968 e pressione um botão para iniciar o teste."
                  : !isListening
                    ? "Controle conectado. Ative o teste para acompanhar os pressionamentos."
                    : pressedControls.size > 0
                      ? `Entrada detectada: ${ARC968_CONTROLS.filter((control) => pressedControls.has(control.id)).map((control) => control.label).join(", ")}.`
                      : "Teste ativo. Pressione um botão da ARC-968."}
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {ARC968_CONTROLS.map((control) => {
                const action = activeProfile.mappings[control.id] || "none"
                const isPressed = isListening && pressedControls.has(control.id)
                const indicatorLabel = isPressed
                  ? `${control.label} pressionado`
                  : isListening
                    ? `Aguardando ${control.label}`
                    : `Teste de entradas inativo para ${control.label}`
                return (
                  <div key={control.id} className={cn("grid min-w-0 grid-cols-1 items-center gap-3 rounded-md border p-3 sm:grid-cols-[minmax(8rem,1fr)_minmax(12rem,1.5fr)]", isPressed ? "border-primary bg-primary/5" : "bg-background")}>
                    <div>
                      <p className="text-sm font-medium">{control.label}</p>
                      <p className="text-xs text-muted-foreground">{control.group} · entrada {control.gamepadIndex + 1}</p>
                    </div>
                    <div className="flex min-w-0 items-center gap-3">
                      <Select value={action} onValueChange={(value) => updateMapping(control.id, value)}>
                        <SelectTrigger className="min-w-0 flex-1" aria-label={`Função para ${control.label}`}>
                          <SelectValue placeholder="Sem função" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="none">Sem função</SelectItem>
                            {classifications.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <span role="img" aria-label={indicatorLabel} title={indicatorLabel} className="flex shrink-0 items-center">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-3 rounded-full border transition-all duration-150",
                            isPressed
                              ? "border-primary bg-primary ring-4 ring-primary/20 animate-pulse"
                              : "border-muted-foreground/30 bg-muted",
                          )}
                        />
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>

            <Button type="button" onClick={handleSaveProfile} disabled={isSaving || isProfilesLoading || loadError}>
              <Save data-icon="inline-start" />
              {isSaving ? "Salvando perfil…" : "Salvar perfil no Supabase"}
            </Button>
            {saveMessage && (
              <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
                {saveMessage}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Classificações disponíveis</CardTitle>
            <CardDescription>As funções atribuídas aparecem na sessão depois da identificação do animal.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="arc968-new-classification">Nova classificação</Label>
              <div className="flex gap-2">
                <Input
                  id="arc968-new-classification"
                  value={newClassificationName}
                  maxLength={60}
                  onChange={(event) => setNewClassificationName(event.target.value)}
                  placeholder="Ex.: Tratamento"
                  disabled={!isAuthenticated || isCreatingClassification}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCreateClassification}
                  disabled={!isAuthenticated || isCreatingClassification || !newClassificationName.trim()}
                >
                  <Plus data-icon="inline-start" />
                  {isCreatingClassification ? "Adicionando…" : "Adicionar"}
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {isAuthenticated ? "A classificação ficará disponível para mapear e selecionar nas sessões." : "Entre na sua conta para salvar classificações personalizadas."}
              </p>
              {classificationMessage && <p className="text-sm text-muted-foreground" role="status" aria-live="polite">{classificationMessage}</p>}
            </div>
            {classifications.map((item) => (
              <div key={item.value} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                <span className="text-sm font-medium">{item.label}</span>
                <div className="flex items-center gap-2">
                  {item.isCustom && <Badge variant="secondary">Personalizada</Badge>}
                  <Badge variant="outline">{Object.values(activeProfile.mappings).filter((value) => value === item.value).length} entradas</Badge>
                </div>
              </div>
            ))}
            <p className="text-xs leading-relaxed text-muted-foreground">O navegador expõe as entradas de gamepad em índices padronizados. Confirme o número real de botões e o mapeamento do direcional na placa antes de usar em manejo.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
