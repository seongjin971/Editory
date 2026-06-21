"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { exportManuscriptText } from "@/app/actions";

export function ManuscriptExportButton({
  label,
  manuscriptId,
  projectId,
  size = "sm",
}: {
  label: string;
  manuscriptId?: string;
  projectId: string;
  size?: "sm" | "md";
}) {
  const [busy, setBusy] = useState(false);

  async function handleExport() {
    setBusy(true);

    try {
      const result = await exportManuscriptText({
        projectId,
        manuscriptId: manuscriptId ?? null,
      });

      if (!result) {
        return;
      }

      const blob = new Blob([`\uFEFF${result.content}`], {
        type: "text/plain;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      className={
        size === "md"
          ? "inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          : "inline-flex h-9 items-center justify-center gap-2 rounded-md border border-[var(--line)] px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
      }
      disabled={busy}
      onClick={handleExport}
      type="button"
    >
      <Download aria-hidden="true" className="h-4 w-4" />
      {busy ? "내보내는 중" : label}
    </button>
  );
}
