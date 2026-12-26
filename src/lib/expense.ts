import { L } from './tx';

/** Kinds of expense claims. */
export const CATEGORY: Record<string, string> = L({ travel: 'Travel', meal: 'Meals', lodging: 'Accommodation', fuel: 'Fuel', material: 'Materials', other: 'Other' });
