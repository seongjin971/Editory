import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { AccountSwitcher } from "@/components/account-switcher";
import { GlobalSettingsBackLink } from "@/components/settings/global-settings-back-link";
import { GlobalSettingsPanel } from "@/components/settings/global-settings-panel";
import { isAdminAccount } from "@/lib/admin-auth";
import { requireUser } from "@/lib/auth";

export default async function GlobalSettingsPage() {
  const user = await requireUser();

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-8 md:px-8">
      <GlobalSettingsBackLink />

      <header className="mt-6">
        <p className="text-sm font-semibold text-[var(--accent)]">Editory</p>
        <h1 className="mt-2 text-3xl font-bold tracking-normal">전역 설정</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
          모든 프로젝트에 공통으로 적용되는 설정입니다. 프로젝트별 제목·장르·삭제는 각
          프로젝트의 <strong>프로젝트 설정</strong>에서 관리하세요.
        </p>
      </header>

      <section className="mt-8 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[var(--foreground)]">계정</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              로그인 계정을 확인하거나 다른 계정으로 전환합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isAdminAccount(user) ? (
              <Link
                className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--panel-soft)]"
                href="/admin"
              >
                <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                계정 관리
              </Link>
            ) : null}
            <AccountSwitcher email={user.email} />
          </div>
        </div>
      </section>

      <div className="mt-5">
        <GlobalSettingsPanel />
      </div>
    </main>
  );
}
