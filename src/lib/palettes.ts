import { L } from './tx';

// ImeceOS palettes (dark/light). Family default: Classic; the light twin (classicLight) is what a new visitor sees.
export const PALETTES = L([{"key": "marble", "name": 'Marble', "a": "#f2eee6", "b": "#9aa0a6"}, {"key": "oasis", "name": 'Oasis', "a": "#f5bd02", "b": "#54c08a"}, {"key": "orange", "name": 'Saffron', "a": "#ff6a1f", "b": "#ffb13d"}, {"key": "yellow", "name": 'Lemon', "a": "#ffd23f", "b": "#ff9f43"}, {"key": "beige", "name": 'Beige', "a": "#6fcf8e", "b": "#d9b48a"}, {"key": "classic", "name": 'Classic', "a": "#1c1a18", "b": "#9a6a3c"}, {"key": "green", "name": 'Mint', "a": "#3ee08f", "b": "#b6f36a"}, {"key": "blue", "name": 'Ultramarine', "a": "#5b7cff", "b": "#39d0ff"}, {"key": "red", "name": 'Pomegranate', "a": "#ff4d63", "b": "#ff9e7a"}, {"key": "teal", "name": 'Iznik', "a": "#2dd4cf", "b": "#4fa3ff"}, {"key": "purple", "name": 'Amethyst', "a": "#a57bff", "b": "#5fa8ff"}, {"key": "gulf", "name": 'Gulf', "a": "#ef915c", "b": "#6fb0c5"}, {"key": "pink", "name": 'Rose', "a": "#ff3fa4", "b": "#a26bff"}, {"key": "mono", "name": 'Black', "a": "#ffffff", "b": "#9a9a9a"}] as const);
export const DEFAULT_PALETTE = "classic";
/** Between light and dark; exists for the default family only. */
export const DIM_PALETTE = "classicDim";
