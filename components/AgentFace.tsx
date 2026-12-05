/**
 * An AI employee's face, in whichever of the three looks the business chose.
 *
 * The simple figure is drawn here rather than loaded as an image so it can take
 * the business's colour and move: it waves on first appearance and breathes
 * after that, which is most of what makes it feel present rather than a logo.
 */
import { lookImage, type Look } from "@/lib/looks";

export function AgentFace({ look, name, color, size = 40, tall = false, radius, live = false, className }: {
  look?: Look | null; name: string; color: string; size?: number;
  /** 4:5 rather than square, for the large portrait beside a conversation. */
  tall?: boolean;
  radius?: number; live?: boolean; className?: string;
}) {
  const src = lookImage(look);
  const r = radius ?? Math.round(size * 0.3);
  const h = tall ? Math.round(size * 1.25) : size;
  const box: React.CSSProperties = {
    width: size, height: h, borderRadius: r, flex: "none", position: "relative",
    overflow: "hidden", display: "grid", placeItems: "center",
  };

  if (src) {
    return (
      <span className={className} style={box}>
        <img src={src} alt={name} width={size} height={h}
             style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 22%", display: "block" }} />
        {live && <LiveDot size={size} />}
      </span>
    );
  }

  return (
    <span className={`af-simple ${className ?? ""}`} role="img" aria-label={name}
          style={{ ...box, background: `color-mix(in oklab, ${color} 14%, #fff)` }}>
      <svg viewBox="0 0 120 120" width={size * (tall ? 0.8 : 1)} height={size * (tall ? 0.8 : 1)} aria-hidden>
        <g className="af-body" stroke={color} strokeWidth="8" strokeLinecap="round" fill="none">
          <circle cx="60" cy="34" r="15" fill={color} stroke="none" />
          <path d="M60 56v32M60 88l-14 22M60 88l14 22M60 64l-18 14" />
          <path className="af-wave" d="M60 64l18 -16" />
        </g>
      </svg>
      {live && <LiveDot size={size} />}
      <style dangerouslySetInnerHTML={{ __html: FACE_CSS }} />
    </span>
  );
}

function LiveDot({ size }: { size: number }) {
  const d = Math.max(8, Math.round(size * 0.18));
  return (
    <i aria-hidden style={{
      position: "absolute", right: Math.round(size * 0.06), bottom: Math.round(size * 0.06),
      width: d, height: d, borderRadius: "50%", background: "#1DB45A", boxShadow: "0 0 0 2px #fff",
    }} />
  );
}

const FACE_CSS = `
.af-simple .af-body { transform-origin: 60px 110px; animation: afBreathe 3.2s ease-in-out infinite; }
.af-simple .af-wave { transform-origin: 60px 64px; animation: afWave 1.6s cubic-bezier(.34,1.35,.64,1) .3s 2 both; }
@keyframes afBreathe { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
@keyframes afWave { 0%, 100% { transform: rotate(0); } 30% { transform: rotate(-22deg); } 60% { transform: rotate(8deg); } }
@media (prefers-reduced-motion: reduce) { .af-simple .af-body, .af-simple .af-wave { animation: none; } }
`;
