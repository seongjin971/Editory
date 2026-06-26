"use client";

import { FormEvent, KeyboardEvent, useMemo, useState } from "react";
import { ArrowRight, MoreHorizontal, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteProject } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";

export type DashboardProject = {
  characterCount: number;
  description: string | null;
  eventCount: number;
  genre: string | null;
  id: string;
  manuscriptCount: number;
  targetAudience: string | null;
  title: string;
  updatedAtLabel: string;
};

type DashboardProjectListProps = {
  projects: DashboardProject[];
};

function normalizeTitle(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("ko-KR");
}

export function DashboardProjectList({ projects }: DashboardProjectListProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const normalizedQuery = normalizeTitle(query);
  const filteredProjects = useMemo(() => {
    if (!normalizedQuery) {
      return projects;
    }

    return projects.filter((project) =>
      normalizeTitle(project.title).includes(normalizedQuery),
    );
  }, [normalizedQuery, projects]);

  function openProject(projectId: string) {
    router.push(`/projects/${projectId}/write`);
  }

  function openFromQuery() {
    if (!normalizedQuery) {
      setMessage("열 프로젝트 제목을 입력해 주세요.");
      return;
    }

    const exactMatches = projects.filter(
      (project) => normalizeTitle(project.title) === normalizedQuery,
    );

    if (exactMatches.length === 1) {
      openProject(exactMatches[0].id);
      return;
    }

    if (exactMatches.length > 1) {
      setMessage("같은 제목의 프로젝트가 여러 개 있습니다. 아래 목록에서 선택해 주세요.");
      return;
    }

    if (filteredProjects.length === 1) {
      openProject(filteredProjects[0].id);
      return;
    }

    setMessage("일치하는 프로젝트가 없습니다. 제목을 조금 더 정확히 입력해 주세요.");
  }

  function handleQuickOpen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    openFromQuery();
  }

  function handleQuickOpenKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) {
      return;
    }

    event.preventDefault();
    openFromQuery();
  }

  return (
    <div className="space-y-3">
      <form
        className="flex flex-col gap-3 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-3 lg:flex-row lg:items-center"
        onSubmit={handleQuickOpen}
      >
        <label
          className="shrink-0 text-sm font-bold text-[var(--foreground)]"
          htmlFor="project-quick-open"
        >
          빠른 열기
        </label>
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
          />
          <input
            className="field-input pl-9"
            id="project-quick-open"
            onChange={(event) => {
              setQuery(event.target.value);
              setMessage(null);
            }}
            onKeyDown={handleQuickOpenKeyDown}
            placeholder="프로젝트 제목 검색"
            type="text"
            value={query}
          />
        </div>
        <button
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold text-[var(--foreground)] transition hover:border-[var(--accent)] hover:bg-[var(--panel-soft)]"
          type="submit"
        >
          열기
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </button>
        {message ? (
          <p className="rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-sm text-[var(--muted)] lg:basis-full">
            {message}
          </p>
        ) : null}
      </form>

      <section className="rounded-lg border border-[var(--line)] bg-[var(--panel)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[var(--foreground)]">내 프로젝트</h2>
            <span className="rounded-full bg-[var(--panel-soft)] px-2 py-0.5 text-xs font-bold text-[var(--muted)]">
              {filteredProjects.length}
            </span>
          </div>
          {normalizedQuery ? (
            <span className="text-xs font-semibold text-[var(--muted)]">
              전체 {projects.length}개 중 검색 결과
            </span>
          ) : null}
        </div>
        <div className="divide-y divide-[var(--line)] lg:hidden">
          {filteredProjects.map((project) => (
            <article className="space-y-3 px-4 py-4" key={project.id}>
              <button
                className="block min-w-0 text-left"
                onClick={() => openProject(project.id)}
                type="button"
              >
                <h3 className="line-clamp-2 font-semibold text-[var(--foreground)]">
                  {project.title}
                </h3>
                <p className="mt-1 line-clamp-1 text-sm text-[var(--muted)]">
                  {project.description || "프로젝트 설명 없음"}
                </p>
                <ProjectTags project={project} />
              </button>

              <div className="rounded-lg bg-[var(--panel-soft)] p-3 text-xs text-[var(--muted)]">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="font-bold text-[var(--foreground)]">상태</span>{" "}
                    원고 {project.manuscriptCount} · 인물 {project.characterCount} · 사건{" "}
                    {project.eventCount}
                  </span>
                  <span>
                    <span className="font-bold text-[var(--foreground)]">최근 수정</span>{" "}
                    {project.updatedAtLabel}
                  </span>
                </div>
              </div>

              <ProjectActions mobile project={project} />
            </article>
          ))}
          {filteredProjects.length === 0 ? (
            <EmptyProjectList />
          ) : null}
        </div>

        <div className="hidden lg:block">
          <div className="grid grid-cols-[minmax(360px,1.6fr)_170px_90px_100px_90px_120px] border-b border-[var(--line)] bg-[var(--panel-soft)] px-4 py-2.5 text-xs font-bold text-[var(--muted)]">
            <span>프로젝트</span>
            <span>수정일</span>
            <span className="text-center">원고</span>
            <span className="text-center">등장인물</span>
            <span className="text-center">사건</span>
            <span />
          </div>
          <div className="divide-y divide-[var(--line)]">
            {filteredProjects.map((project) => (
              <article
                className="group grid grid-cols-[minmax(360px,1.6fr)_170px_90px_100px_90px_120px] items-center gap-4 px-4 py-4 transition-colors hover:bg-[var(--panel-soft)]"
                key={project.id}
              >
                <button
                  className="min-w-0 text-left"
                  onClick={() => openProject(project.id)}
                  type="button"
                >
                  <h3 className="truncate font-semibold text-[var(--foreground)]">
                    {project.title}
                  </h3>
                  <p className="mt-1 line-clamp-1 text-sm text-[var(--muted)]">
                    {project.description || "프로젝트 설명 없음"}
                  </p>
                  <ProjectTags project={project} />
                </button>
                <span className="whitespace-nowrap text-xs font-medium text-[var(--muted)]">
                  {project.updatedAtLabel}
                </span>
                <span className="text-center text-sm font-bold tabular-nums">
                  {project.manuscriptCount}
                </span>
                <span className="text-center text-sm font-bold tabular-nums">
                  {project.characterCount}
                </span>
                <span className="text-center text-sm font-bold tabular-nums">
                  {project.eventCount}
                </span>
                <ProjectActions project={project} />
              </article>
            ))}
            {filteredProjects.length === 0 ? (
              <EmptyProjectList />
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

function ProjectTags({ project }: { project: DashboardProject }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
      {project.genre ? (
        <span className="rounded-full border border-[var(--line)] px-2 py-0.5">
          {project.genre}
        </span>
      ) : null}
      {project.targetAudience ? (
        <span className="rounded-full border border-[var(--line)] px-2 py-0.5">
          {project.targetAudience}
        </span>
      ) : null}
    </div>
  );
}

function ProjectActions({
  mobile = false,
  project,
}: {
  mobile?: boolean;
  project: DashboardProject;
}) {
  return (
    <div
      className={
        mobile
          ? "flex items-center gap-1 sm:justify-end"
          : "flex items-center justify-end gap-1"
      }
    >
      <Link
        className={
          mobile
            ? "inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] sm:flex-none"
            : "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)]"
        }
        href={`/projects/${project.id}/write`}
      >
        쓰기
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
      <details className="relative">
        <summary
          aria-label={`${project.title} 프로젝트 작업`}
          className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-md border border-transparent text-[var(--muted)] transition hover:border-[var(--line)] hover:bg-[var(--panel)] hover:text-[var(--foreground)] [&::-webkit-details-marker]:hidden"
          title="프로젝트 작업"
        >
          <MoreHorizontal aria-hidden="true" className="h-4 w-4" />
        </summary>
        <div className="absolute right-0 top-11 z-20 w-44 rounded-md border border-[var(--line)] bg-[var(--panel)] p-1.5 shadow-[var(--shadow-soft)]">
          <form
            action={deleteProject}
            onSubmit={(event) => {
              const confirmed = window.confirm(
                `"${project.title}" 프로젝트를 삭제할까요?\n원고와 분석 결과도 함께 삭제되며 되돌릴 수 없습니다.`,
              );

              if (!confirmed) {
                event.preventDefault();
              }
            }}
          >
            <input name="projectId" type="hidden" value={project.id} />
            <SubmitButton
              className="h-9 w-full justify-start whitespace-nowrap px-3"
              pendingText="삭제 중"
              variant="danger"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              프로젝트 삭제
            </SubmitButton>
          </form>
        </div>
      </details>
    </div>
  );
}

function EmptyProjectList() {
  return (
    <div className="px-6 py-12 text-center">
      <p className="text-sm font-semibold text-[var(--foreground)]">
        검색 결과가 없습니다
      </p>
      <p className="mt-1 text-sm text-[var(--muted)]">
        다른 제목으로 다시 검색해 보세요.
      </p>
    </div>
  );
}
