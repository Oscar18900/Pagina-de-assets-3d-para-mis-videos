import type { AspectRatioId } from '../assets/types';

interface ViewportOverlaysProps {
  aspectRatio: AspectRatioId;
  showRuleOfThirds: boolean;
}

function getRatioFraction(aspectRatio: AspectRatioId): number | null {
  switch (aspectRatio) {
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case 'free':
      return null;
  }
}

export function ViewportOverlays({ aspectRatio, showRuleOfThirds }: ViewportOverlaysProps) {
  const ratio = getRatioFraction(aspectRatio);

  // Use CSS aspect-ratio centered container inside pointer-events-none overlay
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
      {ratio === null ? (
        showRuleOfThirds && (
          <div className="relative w-full h-full border border-amber-400/20">
            <RuleOfThirdsLines />
          </div>
        )
      ) : (
        <div className="relative w-full h-full flex items-center justify-center">
          <div
            className="relative max-w-full max-h-full border-2 border-amber-400/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.62)]"
            style={{
              aspectRatio: `${ratio}`,
              width: ratio >= 1 ? 'min(94%, calc(90vh * ' + ratio + '))' : 'auto',
              height: ratio < 1 ? '90%' : 'auto',
            }}
          >
            <span className="absolute -top-6 left-0 text-[10px] font-mono tracking-wider text-amber-300 bg-zinc-950/80 px-1.5 py-0.5 rounded">
              {aspectRatio}
            </span>
            {showRuleOfThirds && <RuleOfThirdsLines />}
          </div>
        </div>
      )}
    </div>
  );
}

function RuleOfThirdsLines() {
  return (
    <div className="absolute inset-0">
      <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/30" />
      <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/30" />
      <div className="absolute top-1/3 left-0 right-0 h-px bg-white/30" />
      <div className="absolute top-2/3 left-0 right-0 h-px bg-white/30" />
    </div>
  );
}
