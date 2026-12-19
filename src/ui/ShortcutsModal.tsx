import { Keyboard, X } from 'lucide-react';

interface ShortcutGroup {
  title: string;
  items: Array<[keys: string, action: string]>;
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'General',
    items: [
      ['Ctrl + S', 'Guardar escena, cámaras y keyframes'],
      ['Espacio', 'Reproducir / pausar (modo Animar)'],
      ['F', 'Cambiar entre Órbita y 1ª persona'],
    ],
  },
  {
    title: 'Objetos (vista Órbita)',
    items: [
      ['Clic', 'Seleccionar objeto'],
      ['W / E / R  ·  1 / 2 / 3', 'Mover / Rotar / Escalar'],
      ['Supr', 'Borrar el objeto seleccionado'],
      ['Esc', 'Quitar la selección'],
    ],
  },
  {
    title: '1ª persona',
    items: [
      ['Arrastrar', 'Mirar alrededor'],
      ['W A S D / Flechas', 'Moverse'],
      ['Q / E', 'Bajar / subir'],
      ['Shift / Alt', 'Más rápido / más lento'],
      ['Rueda', 'Avanzar / retroceder'],
    ],
  },
  {
    title: 'Línea de tiempo (modo Animar)',
    items: [
      ['Arrastrar en vacío', 'Seleccionar varios keyframes'],
      ['Shift / Ctrl + clic', 'Sumar o quitar de la selección'],
      ['Arrastrar keyframe', 'Mover la selección (se pega a cuadros y al cabezal)'],
      ['Doble clic', 'Llevar el cabezal al keyframe'],
      ['Clic derecho', 'Interpolación, copiar, pegar, borrar'],
      ['Supr', 'Borrar keyframes seleccionados'],
      ['Ctrl + C / Ctrl + V', 'Copiar / pegar en el cabezal'],
      ['Ctrl + A', 'Seleccionar todos'],
      ['Ctrl + Z / Ctrl + Shift + Z', 'Deshacer / rehacer keyframes'],
      ['F9', 'Interpolación suave (Easy Ease)'],
      ['Ctrl + Alt + H', 'Mantener (Hold)'],
      ['J / K', 'Keyframe anterior / siguiente'],
      ['Re Pág / Av Pág', 'Cuadro anterior / siguiente (Shift: 10)'],
      ['Inicio / Fin', 'Primer / último cuadro'],
      ['U', 'Ver solo huesos animados / todos'],
      ['Alt + rueda  ·  = / -', 'Zoom de la línea de tiempo'],
    ],
  },
];

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-zinc-900 px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-zinc-400" />
            Atajos de teclado
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 grid sm:grid-cols-2 gap-x-8 gap-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
                {group.title}
              </h4>
              <dl className="space-y-1.5">
                {group.items.map(([keys, action]) => (
                  <div key={keys + action} className="flex items-baseline justify-between gap-3 text-xs">
                    <dt className="text-zinc-300">{action}</dt>
                    <dd className="shrink-0 font-mono text-[11px] text-zinc-400 bg-zinc-950 border border-zinc-800 rounded px-1.5 py-0.5">
                      {keys}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
