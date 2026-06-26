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
    "bg-[var(--accent)] text-white hover:bg-[var(--accent-strong)] disabled:opacity-50",
  secondary:
    "border border-[var(--line)] bg-[var(--panel)] text-[var(--foreground)] hover:border-[var(--muted)] disabled:opacity-50",
  danger:
    "border border-[var(--line)] bg-[var(--panel)] text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-50",
  cost:
    "border border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)] hover:brightness-95 disabled:opacity-50",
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
