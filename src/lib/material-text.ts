/** What the site is asked about a material: its name with the size and the color, as they are typed. */
export const materialText = (r: { description?: string | null; size_info?: string | null; color?: string | null }) =>
  [r.description, r.size_info, r.color].map((x) => x?.trim()).filter(Boolean).join(' ').slice(0, 500);
