import { Plus, Settings2 } from "lucide-react";
import Link from "next/link";
import { DashboardProjectList } from "@/components/dashboard-project-list";
import { getDashboardProjects } from "@/lib/data";
import { formatDate } from "@/lib/format";

export default async function DashboardPage() {
  const projects = await getDashboardProjects();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-5 px-5 py-7 md:px-8">
      <header className="flex flex-col gap-5 border-b border-[var(--line)] pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-bold uppercase text-[var(--accent)]">Editory</p>
          <h1 className="mt-1 text-3xl font-bold tracking-normal text-[var(--foreground)]">
            프로젝트
          </h1>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Link
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--panel-soft)]"
            href="/settings?returnTo=/dashboard"
          >
            <Settings2 aria-hidden="true" className="h-4 w-4" />
            전역 설정
          </Link>
          <Link
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
            href="/projects/new"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            새 프로젝트
          </Link>
        </div>
      </header>

      {projects.length === 0 ? (
        <section className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--panel)] p-10 text-center">
          <h2 className="text-lg font-semibold">아직 프로젝트가 없습니다</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            첫 원고 프로젝트를 만들고 바로 쓰기를 시작하세요.
          </p>
          <Link
            className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white"
            href="/projects/new"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            프로젝트 만들기
          </Link>
        </section>
      ) : (
        <DashboardProjectList
          projects={projects.map((project) => ({
            characterCount: project.characterCount,
            description: project.description,
            eventCount: project.eventCount,
            genre: project.genre,
            id: project.id,
            manuscriptCount: project.manuscriptCount,
            targetAudience: project.targetAudience,
            title: project.title,
            updatedAtLabel: formatDate(project.updatedAt),
          }))}
        />
      )}
    </main>
  );
}
