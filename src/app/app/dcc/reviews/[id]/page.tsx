import { redirect } from 'next/navigation';
export default function Old({ params }: { params: { id: string } }) { redirect(`/app/dcc/workflows/${params.id}`); }
