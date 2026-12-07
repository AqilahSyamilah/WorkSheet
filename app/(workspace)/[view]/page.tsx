import { notFound } from 'next/navigation';

export default async function ViewPage({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  if (!['calendar', 'worksheets', 'settings'].includes(view)) notFound();
  return null;
}
