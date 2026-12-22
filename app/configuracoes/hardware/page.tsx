import Link from "next/link"
import { ArrowLeft, Gamepad2, Scale } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function HardwareSettingsPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-center gap-4">
        <Button variant="outline" size="sm" asChild>
          <Link href="/configuracoes">
            <ArrowLeft data-icon="inline-start" />
            Configurações
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Configuração de hardware</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">Gerencie os dispositivos usados nas sessões de curral.</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <Scale className="mb-2 size-5 text-primary" aria-hidden="true" />
            <CardTitle>Balança XR5000</CardTitle>
            <CardDescription>Configuração de comunicação e leitura da balança.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/comunicacao">Abrir configuração da balança</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Gamepad2 className="mb-2 size-5 text-primary" aria-hidden="true" />
            <CardTitle>Botoeiras ARC-968</CardTitle>
            <CardDescription>Crie perfis e associe botões e direções a classificações zootécnicas.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/configuracoes/hardware/botoeiras">Configurar botoeiras</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
