"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

function safeReturnTo(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }

  return value;
}

export function GlobalSettingsBackLink() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get("returnTo"));

  if (returnTo) {
    return (
      <Link
        className="inline-flex items-center gap-2 rounded-md text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)]"
        href={returnTo}
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        이전 화면
      </Link>
    );
  }

  return (
    <button
      className="inline-flex items-center gap-2 rounded-md text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)]"
      onClick={() => {
        if (window.history.length > 1) {
          router.back();
          return;
        }

        router.push("/dashboard");
      }}
      type="button"
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      이전 화면
    </button>
  );
}
