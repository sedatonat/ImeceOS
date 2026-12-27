import { redirect } from 'next/navigation';
export default async function Old(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  redirect(`/app/dcc/workflows/${params.id}`);
}
