/**
 * Loads the compiled sector packs. Source of truth: agents/*.md + agents/sectors/*.yaml.
 * Regenerate with:  python3 scripts/compile.py --emit-runtime
 */
import packsJson from './sector-packs.generated.json';
import type { RuntimePacks } from './prompt';

export const SECTOR_PACKS = packsJson as unknown as RuntimePacks;
