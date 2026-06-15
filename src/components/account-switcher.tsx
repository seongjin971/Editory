"use client";

import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/auth-actions";

export function AccountSwitcher({ email }: { email: string }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
      <span className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-2 font-semibold text-[var(--muted)]">
        로그인 계정: <strong className="text-[var(--foreground)]">{email}</strong>
      </span>
      <form action={logoutAction}>
        <button
          className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 font-semibold text-[var(--foreground)] transition hover:bg-[var(--panel-soft)]"
          type="submit"
        >
          <LogOut aria-hidden="true" className="h-4 w-4" />
          다른 계정으로 로그인
        </button>
      </form>
    </div>
  );
}
