import type { Recipe } from './core/types';

/** Recipes are loaded only on the page that needs them. */
export const recipes: Record<string, () => Promise<Recipe>> = {
  'fantasy-zone': () => import('./fantasy-zone/recipe').then((m) => m.default),
  'landstalker': () => import('./landstalker/recipe').then((m) => m.default),
  'neo-bobble': () => import('./neo-bobble/recipe').then((m) => m.default),
  'neo-ghouls': () => import('./neo-ghouls/recipe').then((m) => m.default),
  'monster-world-iv': () => import('./monster-world-iv/recipe').then((m) => m.default),
  'smash-tv': () => import('./smash-tv/recipe').then((m) => m.default),
  'shadow-dancer': () => import('./shadow-dancer/recipe').then((m) => m.default),
  'parodius': () => import('./parodius/recipe').then((m) => m.default),
  'lady-killer': () => import('./lady-killer/recipe').then((m) => m.default),
};
