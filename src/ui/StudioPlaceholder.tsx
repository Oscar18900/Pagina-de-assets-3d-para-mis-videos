import { ArrowLeft } from 'lucide-react';

interface StudioPlaceholderProps {
  target: { kind: string; id: string; sceneStateId?: string };
  onBack: () => void;
}

export function StudioPlaceholder({ target, onBack }: StudioPlaceholderProps) {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Volver al Proyecto
        </button>
        <h2 className="text-lg font-semibold text-amber-400">Estudio 3D (Hito 3)</h2>
        <p className="text-sm text-zinc-300">
          Asset seleccionado: <code>{target.kind}</code> / <code>{target.id}</code>
        </p>
      </div>
    </div>
  );
}
