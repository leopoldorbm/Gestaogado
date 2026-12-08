"use client"

import { createContext, useContext, useState, useEffect, type ReactNode } from "react"

interface Fazenda {
  id: string
  nome: string
  cidade?: string | null
  estado?: string | null
  fora_do_brasil?: boolean | null
  latitude?: number | null
  longitude?: number | null
  localizacao?: string | null
}

type FarmDialogAction = { type: "create" } | { type: "edit"; farmId: string } | null

interface FarmContextType {
  pendingFarmAction: FarmDialogAction
  setPendingFarmAction: (action: FarmDialogAction) => void
  selectedFarmIds: string[] | null
  setSelectedFarms: (farmIds: string[] | null) => void
  selectedFarm: string | null
  setSelectedFarm: (farmId: string | null) => void
  fazendas: Fazenda[]
  setFazendas: (fazendas: Fazenda[]) => void
  isLoading: boolean
  setIsLoading: (loading: boolean) => void
}

const FarmContext = createContext<FarmContextType | undefined>(undefined)

export function FarmProvider({ children }: { children: ReactNode }) {
  const [pendingFarmAction, setPendingFarmAction] = useState<FarmDialogAction>(null)
  const [selectedFarmIds, setSelectedFarmIds] = useState<string[] | null>(null)
  const [fazendas, setFazendas] = useState<Fazenda[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isInitialized, setIsInitialized] = useState(false)

  useEffect(() => {
    const savedSelection = localStorage.getItem("selectedFarms")
    const legacySelection = localStorage.getItem("selectedFarm")

    if (savedSelection !== null) {
      try {
        const parsedSelection: unknown = JSON.parse(savedSelection)
        setSelectedFarmIds(
          Array.isArray(parsedSelection) && parsedSelection.length > 0
            ? parsedSelection.filter((farmId): farmId is string => typeof farmId === "string")
            : null,
        )
      } catch {
        setSelectedFarmIds(savedSelection !== "null" ? [savedSelection] : null)
      }
    } else if (legacySelection && legacySelection !== "null" && legacySelection !== "undefined") {
      setSelectedFarmIds([legacySelection])
    }

    setIsInitialized(true)
  }, [])

  useEffect(() => {
    if (!isInitialized) return

    const normalizedSelection = selectedFarmIds?.length ? Array.from(new Set(selectedFarmIds)) : null
    localStorage.setItem("selectedFarms", JSON.stringify(normalizedSelection))
    localStorage.setItem(
      "selectedFarm",
      normalizedSelection?.length === 1 ? normalizedSelection[0] : "null",
    )
  }, [selectedFarmIds, isInitialized])

  const handleSetSelectedFarms = (farmIds: string[] | null) => {
    const normalizedIds = farmIds?.length ? Array.from(new Set(farmIds)) : null
    setSelectedFarmIds(normalizedIds)
  }

  const handleSetSelectedFarm = (farmId: string | null) => {
    handleSetSelectedFarms(farmId ? [farmId] : null)
  }

  const selectedFarm = selectedFarmIds?.length === 1 ? selectedFarmIds[0] : null

  return (
    <FarmContext.Provider
      value={{
        pendingFarmAction,
        setPendingFarmAction,
        selectedFarmIds,
        setSelectedFarms: handleSetSelectedFarms,
        selectedFarm,
        setSelectedFarm: handleSetSelectedFarm,
        fazendas,
        setFazendas,
        isLoading,
        setIsLoading,
      }}
    >
      {children}
    </FarmContext.Provider>
  )
}

export function useFarm() {
  const context = useContext(FarmContext)
  if (context === undefined) {
    throw new Error("useFarm must be used within a FarmProvider")
  }
  return context
}
