import { Suspense } from 'react';
import WorksheetApp from '../worksheet-app';

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <><Suspense fallback={<p className="sign-in" role="status">Opening Worksheet…</p>}><WorksheetApp /></Suspense>{children}</>;
}
