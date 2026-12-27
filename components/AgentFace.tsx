/**
 * An AI employee's face, in whichever of the three looks the business chose.
 *
 * The simple look is the same moving figure the public page uses (LiveFigure),
 * not a second drawing of it. There used to be a separate static one here, and
 * the signup preview, the dashboard and the customer's page each showed a
 * slightly different character. One figure, dressed for the trade, everywhere.
 */
import { lookImage, type Look, type Trade } from "@/lib/looks";
import { LiveFigure, GUIDE_CSS, type Mood } from "@/components/Guide";
import { LiveFace, LIVE_FACE_CSS } from "@/components/LiveFace";

export function AgentFace({ look, name, color, size = 40, tall = false, radius, live = false, trade, mood, className }: {
  look?: Look | null; name: string; color: string; size?: number;
  /** The business's line of work, which decides what the simple figure carries. */
  trade?: Trade;
  /** Given on a customer's page, so a portrait reacts to the conversation. */
  mood?: Mood;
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
        {mood
          ? <><LiveFace look={look!} mood={mood} name={name} closeUp={size <= 80} />
              <style dangerouslySetInnerHTML={{ __html: LIVE_FACE_CSS }} /></>
          : <img src={src} alt={name} width={size} height={h}
                 style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 22%", display: "block" }} />}
        {live && <LiveDot size={size} />}
      </span>
    );
  }

  return (
    <span className={className} style={{ position: "relative", flex: "none", display: "inline-grid" }}>
      <LiveFigure mood="idle" name={name} color={color} width={size} height={h} radius={r}
                  figure={look?.figure} cover={look?.cover} still={look?.still} trade={trade} />
      {live && <LiveDot size={size} />}
      <style dangerouslySetInnerHTML={{ __html: GUIDE_CSS }} />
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
