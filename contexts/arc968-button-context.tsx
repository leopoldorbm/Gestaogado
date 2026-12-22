"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"

export type Arc968Action = "vaca_vazia" | "vaca_cheia" | "vaca_descarte"

export interface Arc968Profile {
  id: string
  name: string
  gamepadId: string | null
  mappings: Record<string, Arc968Action | "">
}

export const ARC968_ACTIONS: { value: Arc968Action; label: string }[] = [
  { value: "vaca_vazia", label: "Vaca vazia" },
  { value: "vaca_cheia", label: "Vaca cheia" },
  { value: "vaca_descarte", label: "Vaca descarte" },
]

export const ARC968_CONTROLS = [
  ...Array.from({ length: 12 }, (_, index) => ({
    id: `button-${index}`,
    label: `Botão ${index + 1}`,
    gamepadIndex: index,
    group: "Botões",
  })),
  { id: "dpad-up", label: "Direcional para cima", gamepadIndex: 12, group: "Direcional" },
  { id: "dpad-down", label: "Direcional para baixo", gamepadIndex: 13, group: "Direcional" },
  { id: "dpad-left", label: "Direcional para esquerda", gamepadIndex: 14, group: "Direcional" },
  { id: "dpad-right", label: "Direcional para direita", gamepadIndex: 15, group: "Direcional" },
] as const

interface Arc968ContextValue {
  profiles: Arc968Profile[]
  activeProfile: Arc968Profile
  activeProfileId: string
  selectProfile: (id: string) => void
  createProfile: (name: string) => void
  updateProfile: (id: string, updates: Partial<Pick<Arc968Profile, "name" | "gamepadId" | "mappings">>) => void
}

const initialProfile: Arc968Profile = {
  id: "veterinario",
  name: "Veterinário",
  gamepadId: null,
  mappings: {},
}

const Arc968Context = createContext<Arc968ContextValue | null>(null)

export function Arc968ButtonProvider({ children }: { children: ReactNode }) {
  const [profiles, setProfiles] = useState<Arc968Profile[]>([initialProfile])
  const [activeProfileId, setActiveProfileId] = useState(initialProfile.id)

  const activeProfile = profiles.find((profile) => profile.id === activeProfileId) ?? profiles[0] ?? initialProfile

  const value = useMemo<Arc968ContextValue>(
    () => ({
      profiles,
      activeProfile,
      activeProfileId,
      selectProfile: setActiveProfileId,
      createProfile: (name) => {
        const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`
        const nextProfile = { id, name, gamepadId: null, mappings: {} }
        setProfiles((current) => [...current, nextProfile])
        setActiveProfileId(id)
      },
      updateProfile: (id, updates) => {
        setProfiles((current) => current.map((profile) => (profile.id === id ? { ...profile, ...updates } : profile)))
      },
    }),
    [profiles, activeProfile, activeProfileId],
  )

  return <Arc968Context.Provider value={value}>{children}</Arc968Context.Provider>
}

export function useArc968Buttons() {
  const context = useContext(Arc968Context)
  if (!context) throw new Error("useArc968Buttons must be used inside Arc968ButtonProvider")
  return context
}

export function getArc968ActionLabel(action: string | undefined) {
  return ARC968_ACTIONS.find((item) => item.value === action)?.label ?? "Sem classificação"
}
