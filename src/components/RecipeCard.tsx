import { memo } from 'react';
import { Link } from 'react-router';
import { Heart } from 'lucide-react';
import type { Recipe } from '@/domain/schema';
import { PASTA_LABEL } from '@/domain/labels';
import { RecipeVisual } from './RecipeVisual';
import { RecipeMark } from './Brand';
import { Stars } from './Rating';
import { ratingSentence } from '@/domain/ratings';
import { useCollections } from '@/state/collections';
import { counted } from '@/domain/text';

export function Minutes({ m }: { m: number }) {
  return (
    <span className="minutes t-data" aria-label={`${counted(m, 'minuto', 'minuti')} in tutto`}>
      {m}′
    </span>
  );
}

/** Cuore dei preferiti: è l'unica parte della card che dipende dalle raccolte, così un cambio non ridisegna tutte le card. */
function FavButton({ id, title }: { id: string; title: string }) {
  const { has, toggle } = useCollections();
  const fav = has('favorite', id);
  return (
    <button
      type="button"
      className={`card__fav ${fav ? 'is-on' : ''}`}
      aria-pressed={fav}
      aria-label={fav ? `Togli ${title} dai preferiti` : `Aggiungi ${title} ai preferiti`}
      onClick={() => void toggle('favorite', id)}
    >
      <Heart size={18} strokeWidth={1.75} fill={fav ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  );
}

// M08: memo, la stessa ricetta (stesso oggetto) non si ridisegna quando il catalogo si riconcilia o i filtri cambiano.
export const RecipeCard = memo(function RecipeCard({ recipe, variant = 'label', eager = false }: { recipe: Recipe; variant?: 'label' | 'row'; eager?: boolean }) {
  const veg = recipe.diets.includes('vegana') ? 'Vegana' : recipe.diets.includes('vegetariana') ? 'Vegetariana' : null;
  return (
    <article className={`card card--${variant}`}>
      <div className="card__visual">
        <RecipeVisual recipe={recipe} eager={eager} decorative />
        <FavButton id={recipe.id} title={recipe.title} />
      </div>
      <div className="card__body">
        <div className="card__meta">
          <RecipeMark recipe={recipe} />
          <Minutes m={recipe.times.total} />
        </div>
        <h3 className="card__title">
          <Link to={`/ricette/${recipe.slug}`} className="card__link">
            {recipe.title}
          </Link>
        </h3>
        <p className="card__sub t-small t-faint">
          {PASTA_LABEL[recipe.pasta.shape]}
          {veg ? ` · ${veg}` : ''}
          {recipe.diets.includes('piccante') ? ' · Piccante' : ''}
        </p>
        <div className="card__spec">
          <span>
            <span className="card__spec-name">Costo</span>
            <Stars value={recipe.ratings.cost} label={ratingSentence('cost', recipe.ratings.cost)} />
          </span>
          <span>
            <span className="card__spec-name">Difficoltà</span>
            <Stars value={recipe.ratings.complexity} label={ratingSentence('complexity', recipe.ratings.complexity)} />
          </span>
        </div>
      </div>
    </article>
  );
});
