import { LoaderCircle } from "lucide-react";

export default function ProjectPageLoading() {
  return (
    <div
      aria-live="polite"
      className="flex min-h-48 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--panel)] text-sm font-semibold text-[var(--muted)]"
      role="status"
    >
      <LoaderCircle
        aria-hidden="true"
        className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]"
      />
      화면을 불러오는 중
    </div>
  );
}
