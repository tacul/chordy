import Link from 'next/link';
import { Layers } from 'lucide-react';
import { cn } from '@/lib/utils';

const date = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Solapas para saltar entre versiones de la misma cancion (otro tono, otro capo, otra transcripcion).
export function VersionTabs({ versions, currentId }) {
  if (!versions || versions.length < 2) return null;
  return (
    <nav aria-label="Versiones" className="no-print hide-in-stage space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Layers className="size-4" />
        {versions.length} versiones
      </p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {versions.map((v, i) => {
          const active = v.id === currentId;
          const details = [v.songKey || 'sin tono', v.capo ? `capo ${v.capo}` : null].filter(Boolean).join(' · ');
          return (
            <Link
              key={v.id}
              href={`/songs/${v.id}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'shrink-0 rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                active ? 'border-brand bg-secondary font-medium' : 'border-border hover:bg-accent',
              )}
            >
              <span className="block">Versión {i + 1}</span>
              <span className="block text-xs text-muted-foreground">
                {details}
                {v.createdAt ? ` · ${date.format(new Date(v.createdAt))}` : ''}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
