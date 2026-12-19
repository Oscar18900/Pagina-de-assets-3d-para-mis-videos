import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  title?: string;
}

/** Botonera de opciones exclusivas (como un radio) con el estilo del estudio. */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          title={opt.title}
          onClick={() => onChange(opt.id)}
          className={`flex-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition cursor-pointer ${
            value === opt.id ? 'bg-zinc-700 text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/** Sección plegable del panel lateral. Recuerda si estaba abierta entre sesiones. */
export function PanelSection({
  id,
  title,
  icon,
  defaultOpen = true,
  children,
}: {
  id: string;
  title: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const storageKey = `studio.panel.${id}`;
  const [open, setOpen] = useState<boolean>(() => {
    const saved = window.localStorage.getItem(storageKey);
    return saved === null ? defaultOpen : saved === '1';
  });

  const toggle = () => {
    setOpen((prev) => {
      window.localStorage.setItem(storageKey, prev ? '0' : '1');
      return !prev;
    });
  };

  return (
    <section className="border-b border-zinc-800/80">
      <button
        type="button"
        onClick={toggle}
        className="w-full flex items-center justify-between px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200 cursor-pointer"
      >
        <span className="flex items-center gap-1.5">
          {icon}
          {title}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? '' : '-rotate-90'}`} />
      </button>
      {open && <div className="px-3.5 pb-4 space-y-3">{children}</div>}
    </section>
  );
}
