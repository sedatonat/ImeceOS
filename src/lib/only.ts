/** A list that must be filled and holds one choice (the first project, the only warehouse) stands filled already; empty as soon as there are two. */
export const only = (rows?: readonly { id: string }[] | null): string => (rows?.length === 1 ? rows[0].id : '');
