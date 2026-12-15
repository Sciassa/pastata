import { memo } from 'react';
import type { Recipe } from '@/domain/schema';
import { recipeVisualDataUri } from '@/visual/plate';
import { PASTA_LABEL } from '@/domain/labels';

/**
 * Illustrazione vettoriale della ricetta (originale, deterministica). Non è una foto: l'alt lo dice.
 * `size` resta per compatibilità: l'SVG è vettoriale e si adatta al contenitore.
 */
export const RecipeVisual = memo(function RecipeVisual({
  recipe,
  className,
  eager = false,
  decorative = false,
}: {
  recipe: Pick<Recipe, 'id' | 'title' | 'pasta' | 'visual'>;
  size?: number;
  className?: string;
  eager?: boolean;
  decorative?: boolean;
}) {
  const uri = recipeVisualDataUri({ id: recipe.id, shape: recipe.pasta.shape, sauce: recipe.visual.sauce, hero: recipe.visual.hero });
  return (
    <img
      className={`recipe-visual ${className ?? ''}`}
      src={uri}
      width={400}
      height={400}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      alt={decorative ? '' : `Illustrazione: ${PASTA_LABEL[recipe.pasta.shape].toLowerCase()} nel piatto, vista dall'alto`}
      draggable={false}
    />
  );
});
