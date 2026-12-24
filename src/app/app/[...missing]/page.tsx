import { notFound } from 'next/navigation';

/** An address under /app that no page answers: it ends on ../not-found.tsx, with the menu still there. */
export default function Missing(): never { notFound(); }
