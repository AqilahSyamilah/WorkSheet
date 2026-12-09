import { notFound } from 'next/navigation';

export default async function ViewPage({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (!['calendar', 'worksheets', 'notes', 'settings'].includes(view)) notFound();
  return null;
}
