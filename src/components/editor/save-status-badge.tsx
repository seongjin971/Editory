import { AlertTriangle, Check, Loader2, PencilLine } from "lucide-react";

export function SaveStatusBadge({
  label,
  status,
}: {
  label?: string;
  status: "saved" | "saving" | "dirty" | "error";
}) {
  const config = {
    saved: {
      icon: Check,
      label: "저장됨",
      className: "bg-[#e4f1ec] text-[#256044]",
    },
    saving: {
      icon: Loader2,
      label: "저장 중",
      className: "bg-[#eef2ef] text-[#58615c]",
    },
    dirty: {
      icon: PencilLine,
      label: "변경사항 있음",
      className: "bg-[#fff6df] text-[#7a4b12]",
    },
    error: {
      icon: AlertTriangle,
      label: "저장 실패",
      className: "bg-[#fff5f5] text-[var(--danger)]",
    },
  }[status];
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex max-w-full items-start gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold leading-5 ${config.className}`}
    >
      <Icon
        aria-hidden="true"
        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${status === "saving" ? "animate-spin" : ""}`}
      />
      <span className="min-w-0 whitespace-normal">{label ?? config.label}</span>
    </span>
  );
}
