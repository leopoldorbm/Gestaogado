"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Separator as FarmMenuSeparator } from "@/components/ui/separator"
import { Settings, LogOut, User, Building2, Home, ArrowLeft, MapPin, Plus, ChevronDown, Pencil, Check } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useRouter } from "next/navigation"
import { useFarm } from "@/contexts/farm-context"
import { cn } from "@/lib/utils"

export function AppHeader() {
  const {
    selectedFarmIds,
    setSelectedFarms,
    setPendingFarmAction,
    fazendas,
    setFazendas,
    isLoading,
    setIsLoading,
  } = useFarm()
  const [userEmail, setUserEmail] = useState<string>("")
  const farmMenuRef = useRef<HTMLDetailsElement>(null)
  const router = useRouter()

  let supabase: any
  try {
    supabase = createClient()
  } catch (error) {
    console.error("[v0] Failed to create Supabase client:", error)
    supabase = null
  }

  useEffect(() => {
    if (supabase) {
      loadUserAndFarms()
    } else {
      console.warn("[v0] Supabase client not available - using offline mode")
      setIsLoading(false)
    }
  }, [])

  const loadUserAndFarms = async () => {
    if (!supabase) return

    setIsLoading(true)
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (user) {
        setUserEmail(user.email || "")

        const { data: farmsData, error } = await supabase
          .from("fazendas")
          .select("id, nome, cidade, estado, fora_do_brasil, latitude, longitude, localizacao")
          .eq("user_id", user.id)
          .order("nome")

        if (error) {
          console.error("[v0] Error loading farms:", error)
        } else {
          setFazendas(farmsData || [])

          const savedFarms = localStorage.getItem("selectedFarms")
          const legacySavedFarm = localStorage.getItem("selectedFarm")
          if (!savedFarms && !legacySavedFarm && farmsData && farmsData.length > 0) {
            setSelectedFarms([farmsData[0].id])
          }
        }
      }
    } catch (error) {
      console.error("[v0] Error loading user and farms:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleFarmToggle = (farmId: string, checked: boolean) => {
    if (selectedFarmIds === null) {
      setSelectedFarms(checked ? [farmId] : null)
      return
    }

    const nextSelection = checked
      ? [...selectedFarmIds, farmId]
      : selectedFarmIds.filter((id) => id !== farmId)
    setSelectedFarms(nextSelection.length > 0 ? nextSelection : null)
  }

  const handleLogout = async () => {
    if (supabase) {
      await supabase.auth.signOut()
    }
    setSelectedFarms(null)
    router.push("/auth/login")
  }

  const getUserInitials = (email: string) => {
    return email.split("@")[0].substring(0, 2).toUpperCase()
  }

  const selectedFarmName =
    selectedFarmIds === null || selectedFarmIds.length === 0
      ? "Todas as fazendas"
      : selectedFarmIds.length === 1
        ? fazendas.find((farm) => farm.id === selectedFarmIds[0])?.nome || "Fazenda selecionada"
        : `${selectedFarmIds.length} fazendas selecionadas`

  if (isLoading) {
    return (
      <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-14 items-center justify-between">
          <div className="flex items-center space-x-4">
<h1 className="hidden text-xl font-semibold md:block">Agro DPE</h1>
          </div>
          <div className="animate-pulse h-8 w-32 bg-muted rounded"></div>
        </div>
      </header>
    )
  }

  return (
    <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-14 items-center justify-between">
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push("/dashboard")}
              className="flex items-center gap-1 bg-transparent"
            >
              <Home className="h-4 w-4" />
              <span className="hidden sm:inline">Inicio</span>
            </Button>
            <Button variant="ghost" size="sm" onClick={() => router.back()} className="flex items-center space-x-1 bg-transparent">
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Voltar</span>
            </Button>
          </div>

          <div className="h-6 w-px bg-border" />

          <h1 className="text-xl font-semibold">Agro DPE</h1>

          <div className="h-6 w-px bg-border" />
          <details ref={farmMenuRef} className="group relative">
            <summary
              aria-controls="farm-selector-content"
              className="flex max-w-40 cursor-pointer list-none items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm font-medium shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-56"
            >
              <Building2 className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{selectedFarmName}</span>
              <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div
              id="farm-selector-content"
              role="region"
              aria-label="Selecionar fazendas"
              className="absolute left-0 top-full z-50 mt-2 max-h-96 w-72 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
            >
              <button
                type="button"
                aria-pressed={selectedFarmIds === null}
                onClick={() => setSelectedFarms(null)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  selectedFarmIds === null && "bg-accent text-accent-foreground",
                )}
              >
                <Building2 className="size-4" aria-hidden="true" />
                Todas as fazendas
                {selectedFarmIds === null && <Check className="ml-auto size-4" aria-hidden="true" />}
              </button>
              <div role="group" aria-label="Fazendas disponíveis" className="flex flex-col gap-1 py-1">
                {fazendas.length === 0 ? (
                  <p className="px-2 py-2 text-sm text-muted-foreground">Nenhuma fazenda cadastrada</p>
                ) : (
                  fazendas.map((farm) => (
                    <label
                      key={farm.id}
                      className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                    >
                      <input
                        type="checkbox"
                        checked={selectedFarmIds?.includes(farm.id) ?? false}
                        onChange={(event) => handleFarmToggle(farm.id, event.currentTarget.checked)}
                        className="size-4 accent-primary"
                      />
                      <span className="truncate">{farm.nome}</span>
                    </label>
                  ))
                )}
              </div>
              <FarmMenuSeparator className="my-1" />
              <div role="group" aria-label="Ações de fazenda" className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (farmMenuRef.current) farmMenuRef.current.open = false
                    setPendingFarmAction({ type: "create" })
                    router.push("/propriedades")
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Nova fazenda
                </button>
                {selectedFarmIds?.length === 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (farmMenuRef.current) farmMenuRef.current.open = false
                      setPendingFarmAction({ type: "edit", farmId: selectedFarmIds[0] })
                      router.push("/propriedades")
                    }}
                    className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    Editar fazenda selecionada
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (farmMenuRef.current) farmMenuRef.current.open = false
                    router.push("/propriedades")
                  }}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MapPin className="size-4" aria-hidden="true" />
                  Gerenciar fazendas
                </button>
              </div>
            </div>
          </details>
        </div>

        <div className="flex items-center space-x-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="relative h-8 w-8 rounded-full bg-transparent">
                <Avatar className="h-8 w-8">
                  <AvatarFallback>{getUserInitials(userEmail)}</AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="end" forceMount>
              <div className="flex items-center justify-start gap-2 p-2">
                <div className="flex flex-col space-y-1 leading-none">
                  <p className="font-medium">{userEmail}</p>
                  {selectedFarmName && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Building2 className="h-3 w-3" />
                      {selectedFarmName}
                    </p>
                  )}
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => router.push("/propriedades")}>
                <MapPin className="mr-2 h-4 w-4" />
                <span>Gerenciar Propriedades</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/configuracoes")}>
                <Settings className="mr-2 h-4 w-4" />
                <span>Configuracoes</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push("/configuracoes")}>
                <User className="mr-2 h-4 w-4" />
                <span>Perfil</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />
                <span>Sair</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
