import { useEffect, useRef, useState } from 'react';
import { Box, Film, Layers } from 'lucide-react';
import { getAssetThumbnail } from '../studio/thumbnailRenderer';
import type { AssetKind } from '../types/project';

interface AssetThumbProps {
  kind: AssetKind;
  id: string;
  className?: string;
}

const FALLBACK_ICON = { model: Box, animation: Film, scene: Layers } as const;

/**
 * Foto del asset. Solo se genera cuando la tarjeta entra en pantalla.
 * Mientras tanto (o si el asset no existe en código) muestra un ícono gris.
 */
export function AssetThumb({ kind, id, className = '' }: AssetThumbProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setSrc(null);
    void getAssetThumbnail(kind, id).then((url) => {
      if (alive) setSrc(url);
    });
    return () => {
      alive = false;
    };
  }, [visible, kind, id]);

  const Icon = FALLBACK_ICON[kind];

  return (
    <div ref={ref} className={`relative overflow-hidden bg-neutral-800/60 ${className}`}>
      {src ? (
        <img src={src} alt="" draggable={false} className="h-full w-full object-contain" />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Icon className="h-6 w-6 text-neutral-600" />
        </div>
      )}
    </div>
  );
}
