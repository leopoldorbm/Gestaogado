"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"

interface ScaleData {
  id: string
  visualId?: string
  electronicId?: string
  weight: number
  stable: boolean
  timestamp: string
}

interface ScaleConnectionContextType {
  isConnected: boolean
  connectionStatus: string
  liveWeight: number | null
  lastReadingTime: string | null
  receivedData: ScaleData | null
  connectToScale: () => Promise<boolean>
  disconnectFromScale: () => void
}

const ScaleConnectionContext = createContext<ScaleConnectionContextType | undefined>(undefined)
const READING_TIMEOUT_MS = 15_000

export function ScaleConnectionProvider({ children }: { children: ReactNode }) {
  const [isConnected, setIsConnected] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState("Conector local não configurado")
  const [liveWeight, setLiveWeight] = useState<number | null>(null)
  const [lastReadingTime, setLastReadingTime] = useState<string | null>(null)
  const [receivedData, setReceivedData] = useState<ScaleData | null>(null)
  const readingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const handleScaleData = (event: Event) => {
      const data = (event as CustomEvent<ScaleData>).detail
      if (
        !data ||
        typeof data.id !== "string" ||
        (data.visualId !== undefined && typeof data.visualId !== "string") ||
        (data.electronicId !== undefined && typeof data.electronicId !== "string") ||
        !Number.isFinite(data.weight) ||
        data.weight <= 0 ||
        typeof data.stable !== "boolean" ||
        typeof data.timestamp !== "string" ||
        Number.isNaN(Date.parse(data.timestamp))
      ) {
        return
      }

      setIsConnected(true)
      setConnectionStatus("Recebendo dados do conector local")
      setLiveWeight(data.weight)
      setLastReadingTime(new Date(data.timestamp).toLocaleTimeString("pt-BR"))
      setReceivedData(data)

      if (readingTimeout.current) clearTimeout(readingTimeout.current)
      readingTimeout.current = setTimeout(() => {
        setIsConnected(false)
        setConnectionStatus("Sem dados recentes do conector local")
      }, READING_TIMEOUT_MS)
    }

    window.addEventListener("scaleDataReceived", handleScaleData)
    return () => {
      window.removeEventListener("scaleDataReceived", handleScaleData)
      if (readingTimeout.current) clearTimeout(readingTimeout.current)
    }
  }, [])

  const connectToScale = async () => {
    setIsConnected(false)
    setConnectionStatus("O app na nuvem precisa de um conector local para acessar a XR5000")
    return false
  }

  const disconnectFromScale = () => {
    if (readingTimeout.current) clearTimeout(readingTimeout.current)
    setIsConnected(false)
    setConnectionStatus("Desconectado do conector local")
    setLiveWeight(null)
    setLastReadingTime(null)
    setReceivedData(null)
  }

  return (
    <ScaleConnectionContext.Provider
      value={{ isConnected, connectionStatus, liveWeight, lastReadingTime, receivedData, connectToScale, disconnectFromScale }}
    >
      {children}
    </ScaleConnectionContext.Provider>
  )
}

export function useScaleConnection() {
  const context = useContext(ScaleConnectionContext)
  if (context === undefined) {
    throw new Error("useScaleConnection must be used within a ScaleConnectionProvider")
  }
  return context
}
