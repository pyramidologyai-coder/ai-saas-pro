/**
 * The ground behind a business's own small pages: a booking, the customer
 * portal, a review. A full field of their colour with the Simple man cut into
 * it, far larger than the screen and one shade off.
 *
 * Fixed behind everything, so a long page scrolls over it and the figure
 * stays put.
 */
import { BrushMan } from "@/components/BrushMan";

export function BrandGround() {
  return (
    <div className="bgr" aria-hidden>
      <BrushMan />
      <style dangerouslySetInnerHTML={{ __html: `
.bgr { position: fixed; inset: 0; z-index: 0; overflow: hidden; background: var(--c); color: var(--deep); pointer-events: none; }
.bgr svg { position: absolute; height: 150vh; width: auto; top: 4vh; left: 50%; margin-left: -34vh; }
/* A narrow screen is mostly card, so the figure comes up from the foot of it:
   head and raised hand in the clear, rather than one arm off the right edge. */
@media (max-width: 640px) { .bgr svg { height: max(150vw, 84vh); top: auto; bottom: -26vh; left: 50%; margin-left: 0; transform: translateX(-46%); } }
` }} />
    </div>
  );
}
