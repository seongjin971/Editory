import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import {
  AdminAccountManager,
  type ManagedAccount,
} from "@/components/admin-account-manager";
import { isAdminAccount, requireAdmin } from "@/lib/admin-auth";
import { getLocalDayStart } from "@/lib/analysis/quota";
import { formatDate } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export default async function AdminPage() {
  const admin = await requireAdmin();
  const todayStart = getLocalDayStart();
  const [
    users,
    projects,
    projectCounts,
    todayAnalysisCounts,
    totalAnalysisCounts,
    manuscriptActivity,
    analysisActivity,
  ] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        createdAt: true,
        email: true,
        id: true,
        role: true,
      },
    }),
    prisma.project.findMany({
      select: {
        id: true,
        ownerId: true,
      },
    }),
    prisma.project.groupBy({
      by: ["ownerId"],
      _count: { id: true },
    }),
    prisma.analysisRun.groupBy({
      by: ["projectId"],
      where: {
        createdAt: { gte: todayStart },
        provider: "openai",
        status: { in: ["completed", "failed"] },
      },
      _count: { id: true },
    }),
    prisma.analysisRun.groupBy({
      by: ["projectId"],
      where: {
        provider: "openai",
        status: { in: ["completed", "failed"] },
      },
      _count: { id: true },
    }),
    prisma.manuscript.groupBy({
      by: ["projectId"],
      _max: { updatedAt: true },
    }),
    prisma.analysisRun.groupBy({
      by: ["projectId"],
      _max: { createdAt: true },
    }),
  ]);
  const projectOwnerById = new Map(
    projects
      .filter((project) => project.ownerId)
      .map((project) => [project.id, project.ownerId as string]),
  );
  const projectCountByOwner = new Map(
    projectCounts
      .filter((row) => row.ownerId)
      .map((row) => [row.ownerId as string, row._count.id]),
  );
  const todayAnalysisCountByOwner = countAnalysisByOwner(
    todayAnalysisCounts,
    projectOwnerById,
  );
  const totalAnalysisCountByOwner = countAnalysisByOwner(
    totalAnalysisCounts,
    projectOwnerById,
  );
  const lastActivityByOwner = new Map<string, Date>();

  for (const row of manuscriptActivity) {
    setLatestOwnerActivity(
      lastActivityByOwner,
      projectOwnerById.get(row.projectId),
      row._max.updatedAt,
    );
  }

  for (const row of analysisActivity) {
    setLatestOwnerActivity(
      lastActivityByOwner,
      projectOwnerById.get(row.projectId),
      row._max.createdAt,
    );
  }

  const accounts: ManagedAccount[] = users.map((user) => ({
    createdAtLabel: formatDate(user.createdAt),
    email: user.email,
    id: user.id,
    isAdmin: isAdminAccount(user),
    isCurrent: user.id === admin.sub,
    lastActivityLabel: formatOptionalDate(lastActivityByOwner.get(user.id)),
    projectCount: projectCountByOwner.get(user.id) ?? 0,
    todayAnalysisCount: todayAnalysisCountByOwner.get(user.id) ?? 0,
    totalAnalysisCount: totalAnalysisCountByOwner.get(user.id) ?? 0,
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

function countAnalysisByOwner(
  rows: Array<{ _count: { id: number }; projectId: string }>,
  projectOwnerById: Map<string, string>,
) {
  const countByOwner = new Map<string, number>();

  for (const row of rows) {
    const ownerId = projectOwnerById.get(row.projectId);

    if (!ownerId) {
      continue;
    }

    countByOwner.set(ownerId, (countByOwner.get(ownerId) ?? 0) + row._count.id);
  }

  return countByOwner;
}

function setLatestOwnerActivity(
  lastActivityByOwner: Map<string, Date>,
  ownerId: string | undefined,
  activityAt: Date | null,
) {
  if (!ownerId || !activityAt) {
    return;
  }

  const current = lastActivityByOwner.get(ownerId);

  if (!current || activityAt > current) {
    lastActivityByOwner.set(ownerId, activityAt);
  }
}

function formatOptionalDate(value: Date | undefined) {
  return value ? formatDate(value) : "없음";
}
