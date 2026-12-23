'use client';
import { useRouter } from 'next/navigation';

/** Goes to the same page of another project. */
export function ProjectJump({ id, label, projects }: { id: string; label: string; projects: { id: string; name: string }[] }) {
  const router = useRouter();
  return <select className="input w-auto max-w-full" value={id} aria-label={label} onChange={(e) => router.push(`/app/projects/${e.target.value}`)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>;
}
