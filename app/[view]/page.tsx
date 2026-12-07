import { notFound } from 'next/navigation';
import WorksheetApp from '../worksheet-app';

export default async function ViewPage({ params, searchParams }: { params: Promise<{ view: string }>; searchParams: Promise<{ date?: string }> }) {
  const { view } = await params;
  const name = { calendar: 'Calendar', worksheets: 'Worksheets', settings: 'Settings' }[view];
  if (!name) notFound();
  const { date } = await searchParams;
  return <WorksheetApp key={`${view}:${date || ''}`} view={name as 'Calendar' | 'Worksheets' | 'Settings'} />;
}
