"use client";

import { useEffect, type ReactNode } from "react";

export function FocusModeShell({
  children,
  onExit,
}: {
  children: ReactNode;
  onExit: () => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onExit();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onExit]);

  return (
    <div className="fixed inset-0 z-50 overflow-auto bg-[var(--background)] text-[var(--foreground)]">
      <button
        className="fixed right-5 top-5 z-[60] inline-flex h-10 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--panel)] px-4 text-sm font-semibold text-[var(--foreground)] shadow-sm transition hover:bg-[var(--panel-soft)]"
        onClick={onExit}
        type="button"
      >
        집중 모드 종료
      </button>
      {children}
    </div>
  );
}
