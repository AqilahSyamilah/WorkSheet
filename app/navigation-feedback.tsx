'use client';

import { useLinkStatus } from 'next/link';

export default function NavigationFeedback() {
  const { pending } = useLinkStatus();
  return <span className={`nav-feedback${pending ? ' is-pending' : ''}`} aria-hidden="true" />;
}
