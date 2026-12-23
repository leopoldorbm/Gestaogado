"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import useSWR from "swr"
import { createClient } from "@/lib/supabase/client"

export type Arc968Action = string

export interface Arc968Classification {
  value: string
  label: string
  isCustom?: boolean
}

export interface Arc968Profile {
  id: string
  name: string
  gamepadId: string | null
  mappings: Record<string, Arc968Action | "">
  isActive: boolean
  isPersisted: boolean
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
  classifications: Arc968Classification[]
  activeProfile: Arc968Profile
  activeProfileId: string
  isAuthenticated: boolean
  isLoading: boolean
  loadError: boolean
  selectProfile: (id: string) => void
  createProfile: (name: string) => void
  createClassification: (name: string) => Promise<void>
  updateProfile: (id: string, updates: Partial<Pick<Arc968Profile, "name" | "gamepadId" | "mappings">>) => void
  saveActiveProfile: () => Promise<void>
}

const initialProfile: Arc968Profile = {
  id: "draft-veterinario",
  name: "Veterinário",
  gamepadId: null,
  mappings: {},
  isActive: true,
  isPersisted: false,
}

const Arc968Context = createContext<Arc968ContextValue | null>(null)

export function Arc968ButtonProvider({ children }: { children: ReactNode }) {
  const supabase = createClient()
  const [draftProfiles, setDraftProfiles] = useState<Arc968Profile[]>([])
  const [profileEdits, setProfileEdits] = useState<Record<string, Partial<Arc968Profile>>>({})
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null)

  const {
    data: userId,
    error: userError,
    isLoading: isUserLoading,
    mutate: mutateUserId,
  } = useSWR<string | null>("arc968-auth-user", async () => {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    return data.session?.user.id ?? null
  })

  const profileKey = userId ? `arc968-button-profiles:${userId}` : null
  const {
    data: savedProfiles = [],
    error: profileError,
    isLoading: areProfilesLoading,
    mutate: refreshProfiles,
  } = useSWR<Arc968Profile[]>(profileKey, async () => {
    if (!userId) return []
    const { data, error } = await supabase
      .from("arc968_button_profiles")
      .select("id, profile_name, gamepad_id, mappings, is_active")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
    if (error) throw error
    return (data ?? []).map((profile) => ({
      id: profile.id,
      name: profile.profile_name,
      gamepadId: profile.gamepad_id,
      mappings: profile.mappings as Arc968Profile["mappings"],
      isActive: profile.is_active,
      isPersisted: true,
    }))
  })

  const {
    data: customClassifications = [],
    error: classificationError,
    isLoading: areClassificationsLoading,
    mutate: refreshClassifications,
  } = useSWR<Arc968Classification[]>(userId ? `arc968-custom-classifications:${userId}` : null, async () => {
    if (!userId) return []
    const { data, error } = await supabase
      .from("arc968_custom_classifications")
      .select("id, name")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
    if (error) throw error
    return (data ?? []).map((item) => ({ value: item.id, label: item.name, isCustom: true }))
  })

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? null
      if (nextUserId !== userId) {
        setDraftProfiles([])
        setProfileEdits({})
        setSelectedProfileId(null)
        void mutateUserId(nextUserId, { revalidate: false })
      }
    })
    return () => data.subscription.unsubscribe()
  }, [mutateUserId, supabase, userId])

  const classifications = useMemo(
    () => [...ARC968_ACTIONS, ...customClassifications],
    [customClassifications],
  )

  const profiles = useMemo(() => {
    const saved = savedProfiles.map((profile) => ({ ...profile, ...profileEdits[profile.id] }))
    const combined = [...saved, ...draftProfiles]
    if (combined.length === 0) return [initialProfile]
    return combined
  }, [draftProfiles, profileEdits, savedProfiles])

  const activeProfileId = profiles.some((profile) => profile.id === selectedProfileId)
    ? selectedProfileId!
    : profiles.find((profile) => profile.isActive)?.id ?? profiles[0].id
  const activeProfile = profiles.find((profile) => profile.id === activeProfileId) ?? initialProfile

  const createProfile = useCallback((name: string) => {
    const nextProfile: Arc968Profile = {
      id: crypto.randomUUID(),
      name: name.trim(),
      gamepadId: null,
      mappings: {},
      isActive: false,
      isPersisted: false,
    }
    setDraftProfiles((current) => [...current, nextProfile])
    setSelectedProfileId(nextProfile.id)
  }, [])

  const createClassification = useCallback(
    async (name: string) => {
      const normalizedName = name.trim()
      if (!normalizedName || normalizedName.length > 60) {
        throw new Error("Informe um nome de até 60 caracteres.")
      }
      if (!userId) throw new Error("Entre na sua conta para salvar classificações.")
      if (classifications.some((item) => item.label.trim().toLocaleLowerCase("pt-BR") === normalizedName.toLocaleLowerCase("pt-BR"))) {
        throw new Error("Já existe uma classificação com esse nome.")
      }

      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError || !authData.user || authData.user.id !== userId) {
        throw new Error("Sua sessão expirou. Entre novamente para salvar a classificação.")
      }

      const { error } = await supabase.from("arc968_custom_classifications").insert({
        user_id: authData.user.id,
        name: normalizedName,
      })
      if (error?.code === "23505") throw new Error("Já existe uma classificação com esse nome.")
      if (error) throw new Error("Não foi possível salvar a classificação. Tente novamente.")
      await refreshClassifications()
    },
    [classifications, refreshClassifications, supabase, userId],
  )

  const updateProfile = useCallback(
    (id: string, updates: Partial<Pick<Arc968Profile, "name" | "gamepadId" | "mappings">>) => {
      if (draftProfiles.some((profile) => profile.id === id) || id === initialProfile.id) {
        setDraftProfiles((current) => {
          const source = current.length ? current : [initialProfile]
          return source.map((profile) => (profile.id === id ? { ...profile, ...updates } : profile))
        })
        return
      }
      setProfileEdits((current) => ({ ...current, [id]: { ...current[id], ...updates } }))
    },
    [draftProfiles],
  )

  const saveActiveProfile = useCallback(async () => {
    if (!userId) throw new Error("Faça login para salvar os perfis ARC-968.")
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError || !authData.user || authData.user.id !== userId) {
      throw new Error("Sua sessão expirou. Entre novamente para salvar os perfis ARC-968.")
    }

    const profile = profiles.find((item) => item.id === activeProfileId)
    if (!profile) throw new Error("Selecione um perfil válido.")
    const profileName = profile.name.trim()
    if (!profileName || profileName.length > 80) throw new Error("O nome do perfil deve ter entre 1 e 80 caracteres.")

    const { error: deactivateError } = await supabase
      .from("arc968_button_profiles")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("user_id", authData.user.id)
    if (deactivateError) throw deactivateError

    const profileData = {
      user_id: authData.user.id,
      profile_name: profileName,
      gamepad_id: profile.gamepadId,
      mappings: profile.mappings,
      is_active: true,
      updated_at: new Date().toISOString(),
    }
    const result = profile.isPersisted
      ? await supabase
          .from("arc968_button_profiles")
          .update(profileData)
          .eq("id", profile.id)
          .eq("user_id", authData.user.id)
          .select("id")
          .single()
      : await supabase.from("arc968_button_profiles").insert(profileData).select("id").single()

    if (result.error) throw result.error
    setDraftProfiles((current) => current.filter((item) => item.id !== profile.id))
    setProfileEdits((current) => {
      const next = { ...current }
      delete next[profile.id]
      return next
    })
    setSelectedProfileId(result.data.id)
    await refreshProfiles()
  }, [activeProfileId, profiles, refreshProfiles, supabase, userId])

  const value = useMemo<Arc968ContextValue>(
    () => ({
      profiles,
      classifications,
      activeProfile,
      activeProfileId,
      isAuthenticated: Boolean(userId),
      isLoading: isUserLoading || areProfilesLoading || areClassificationsLoading,
      loadError: Boolean(userError || profileError || classificationError),
      selectProfile: setSelectedProfileId,
      createProfile,
      createClassification,
      updateProfile,
      saveActiveProfile,
    }),
    [
      profiles,
      classifications,
      activeProfile,
      activeProfileId,
      userId,
      isUserLoading,
      areProfilesLoading,
      areClassificationsLoading,
      userError,
      profileError,
      classificationError,
      createProfile,
      createClassification,
      updateProfile,
      saveActiveProfile,
    ],
  )

  return <Arc968Context.Provider value={value}>{children}</Arc968Context.Provider>
}

export function useArc968Buttons() {
  const context = useContext(Arc968Context)
  if (!context) throw new Error("useArc968Buttons must be used inside Arc968ButtonProvider")
  return context
}

export function getArc968ActionLabel(
  action: string | undefined,
  classifications: readonly Arc968Classification[] = ARC968_ACTIONS,
) {
  return classifications.find((item) => item.value === action)?.label ?? "Sem classificação"
}
