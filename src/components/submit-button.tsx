"use client";

import type { MouseEvent, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { clsx } from "clsx";

type SubmitButtonProps = {
  children: ReactNode;
  pendingText?: string;
  className?: string;
  confirmMessage?: string;
  variant?: "primary" | "secondary" | "danger" | "cost";
};

const variantClass = {
  primary:
    "bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)] disabled:bg-[#8aa7a9]",
  secondary:
    "border border-[var(--line)] bg-white text-[var(--foreground)] hover:border-[#9aa6a0] disabled:text-[var(--muted)]",
  danger:
    "border border-[var(--line)] bg-white text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:text-[var(--danger)]",
  cost:
    "border border-[#f0c56b] bg-[var(--warning-soft)] text-[var(--warning)] hover:bg-[#ffe9a8] disabled:text-[#a98a48]",
};

export function SubmitButton({
  children,
  pendingText = "처리 중",
  className,
  confirmMessage,
  variant = "primary",
}: SubmitButtonProps) {
  const { pending } = useFormStatus();

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (confirmMessage && !window.confirm(confirmMessage)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return (
    <button
      className={clsx(
        "inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition disabled:cursor-not-allowed",
        variantClass[variant],
        className,
      )}
      disabled={pending}
      onClick={handleClick}
      type="submit"
    >
      {pending ? pendingText : children}
    </button>
  );
}
