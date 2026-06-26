import type { ReactNode } from "react";

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--panel)] p-8 text-center">
      <h2 className="text-lg font-semibold text-[var(--foreground)]">{title}</h2>
      {children ? <div className="mt-3 text-sm text-[var(--muted)]">{children}</div> : null}
    </div>
  );
}
