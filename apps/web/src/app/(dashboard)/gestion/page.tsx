import { CalendarDays, CheckCircle2 } from 'lucide-react';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui';

export default function GestionOverviewPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <Badge variant="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
            Sede activa publicada
          </Badge>
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
          Panel de Gestión B2B
        </h1>
        <p className="text-sm text-text-secondary sm:text-base">
          Administrá la agenda diaria, canchas, reglas de precios dinámicos y KPIs de tus sedes.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-brand-primary" aria-hidden="true" />
            <span>Vista operativa lista</span>
          </CardTitle>
          <CardDescription>
            Usá el selector superior para cambiar de sede activa o el menú lateral para navegar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-text-secondary">
            Los módulos de agenda, canchas, precios y KPIs se conectan en las épicas FE-07 y FE-08.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
