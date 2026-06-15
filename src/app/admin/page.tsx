import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import {
  AdminAccountManager,
  type ManagedAccount,
} from "@/components/admin-account-manager";
import { isAdminAccount, requireAdmin } from "@/lib/admin-auth";
import { formatDate } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export default async function AdminPage() {
  const admin = await requireAdmin();
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      _count: {
        select: { projects: true },
      },
      createdAt: true,
      email: true,
      id: true,
      role: true,
    },
  });
  const accounts: ManagedAccount[] = users.map((user) => ({
    createdAtLabel: formatDate(user.createdAt),
    email: user.email,
    id: user.id,
    isAdmin: isAdminAccount(user),
    isCurrent: user.id === admin.sub,
    projectCount: user._count.projects,
  }));

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-5 py-8 md:px-8">
      <Link
        className="inline-flex items-center gap-2 rounded-md text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)]"
        href="/settings"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        전역 설정
      </Link>

      <header className="mt-6">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent)]">
          <ShieldCheck aria-hidden="true" className="h-4 w-4" />
          관리자
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-normal">계정 관리</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
          테스터 계정을 추가하고 비밀번호를 재설정하거나 계정을 삭제합니다.
        </p>
      </header>

      <div className="mt-8">
        <AdminAccountManager accounts={accounts} />
      </div>
    </main>
  );
}
