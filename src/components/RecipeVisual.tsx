import { memo } from 'react';
import type { Recipe } from '@/domain/schema';
import { recipeVisualDataUri } from '@/visual/compose';
import { PASTA_LABEL } from '@/domain/labels';

/** Illustrazione dot-matrix della ricetta (originale, deterministica). Non è una foto: l'alt lo dice. */
export const RecipeVisual = memo(function RecipeVisual({
  recipe,
  size = 40,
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
  const uri = recipeVisualDataUri(
    { id: recipe.id, shape: recipe.pasta.shape, sauce: recipe.visual.sauce, hero: recipe.visual.hero },
    size,
    size,
  );
  return (
    <img
      className={`recipe-visual ${className ?? ''}`}
      src={uri}
      width={size * 12}
      height={size * 12}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      alt={decorative ? '' : `Illustrazione a punti: ${PASTA_LABEL[recipe.pasta.shape].toLowerCase()} nel piatto, vista dall'alto`}
      draggable={false}
    />
  );
});
