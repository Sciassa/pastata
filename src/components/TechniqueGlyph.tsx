import type { Technique } from '@/domain/schema';
import { TECHNIQUE_LABEL } from '@/domain/labels';
import {
  Blend, ChefHat, Citrus, CookingPot, Droplets, Egg, Flame, FlameKindling, Funnel, GlassWater, Hourglass, Microwave, Popcorn,
  RotateCw, Shredder, Hand, Layers, Shapes, Slice, Soup, Thermometer, Timer, Utensils, UtensilsCrossed, Waves, Wheat, type LucideIcon,
} from 'lucide-react';

/** Pittogrammi delle tecniche: icone a tratto (Lucide, ISC), dentro un tondo rosso tenue. */
const T: Record<Technique, LucideIcon> = {
  boil: CookingPot,
  'salt-water': Droplets,
  chop: Slice,
  grate: Shredder,
  saute: Flame,
  fry: FlameKindling,
  toast: Wheat,
  simmer: Soup,
  blend: Blend,
  whisk: Egg,
  roast: Thermometer,
  drain: Funnel,
  'reserve-water': GlassWater,
  toss: RotateCw,
  emulsify: Waves,
  plate: UtensilsCrossed,
  rest: Timer,
  marinate: Hourglass,
  bake: Microwave,
  mix: Utensils,
  zest: Citrus,
  crisp: Popcorn,
  knead: Hand,
  roll: Layers,
  shape: Shapes,
  other: ChefHat,
};

export function TechniqueGlyph({ technique, size = 36, className }: { technique: Technique; size?: number; className?: string }) {
  const Icon = T[technique];
  return (
    <span className={`technique ${className ?? ''}`} style={{ width: size, height: size }} role="img" aria-label={TECHNIQUE_LABEL[technique]}>
      <Icon size={Math.round(size * 0.56)} strokeWidth={1.9} aria-hidden="true" />
    </span>
  );
}
