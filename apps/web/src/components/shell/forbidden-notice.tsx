import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';

export function ForbiddenNotice({ backHref = '/work-orders' }: { backHref?: string }) {
  return (
    <div className="mx-auto max-w-md rounded-lg border border-border-default bg-surface-card p-6 text-center space-y-4 mt-8">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-surface-muted text-text-secondary">
        <ShieldAlert className="h-5 w-5" />
      </div>
      <div className="space-y-1">
        <h1 className="text-base font-semibold text-text-primary">403 — Access restricted</h1>
        <p className="text-sm text-text-secondary">You don&apos;t have access to this view.</p>
      </div>
      <Link
        href={backHref}
        className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover transition-colors"
      >
        Go back to work orders
      </Link>
    </div>
  );
}
