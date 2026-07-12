import { BarChart3, FilePlus2, Pencil, Trash2, WandSparkles } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { analyzeProject, createBlankManuscript, deleteManuscript } from "@/app/actions";
import { EmptyState } from "@/components/empty-state";
import { ManuscriptExportButton } from "@/components/manuscript-export-button";
import { ManuscriptSearch } from "@/components/manuscript-search";
import { ProjectWorkspaceFrame } from "@/components/project-workspace-frame";
import { SubmitButton } from "@/components/submit-button";
import { getManuscriptSummaries, getProjectOverview } from "@/lib/data";
import { formatDate, formatNumber } from "@/lib/format";

// 개요 페이지를 흡수한 원고 허브 — 지표·최근 분석 요약 + 챕터 관리 테이블.
export default async function ManuscriptListPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  async function createAndOpenManuscript() {
    "use server";

    const { manuscriptId } = await createBlankManuscript(projectId);
    redirect(`/projects/${projectId}/write?manuscriptId=${manuscriptId}`);
  }

  const [project, manuscripts] = await Promise.all([
    getProjectOverview(projectId),
    getManuscriptSummaries(projectId),
  ]);

  if (!project) {
    notFound();
  }

  const latestRun = project.analysisRuns[0];
  const totalCharacters = manuscripts.reduce(
    (sum, manuscript) => sum + manuscript.characterCount,
    0,
  );
  const projectDescription = meaningfulProjectText(project.description);

  return (
    <ProjectWorkspaceFrame
      meta={`${manuscripts.length}개 챕터 · ${formatNumber(totalCharacters)}자`}
      pageKey="manuscripts"
      projectId={projectId}
      title="원고"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          {projectDescription ? (
            <p className="max-w-2xl text-sm leading-6 text-[var(--muted)]">
              {projectDescription}
            </p>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2">
            <form action={analyzeProject}>
              <input name="projectId" type="hidden" value={projectId} />
              <SubmitButton
                confirmMessage="AI 분석을 실행할까요?\n\nAI 분석에는 OpenAI API 비용이 발생할 수 있습니다. 한도 5달러 환경에서는 필요한 경우에만 실행하세요."
                pendingText="분석 중"
                variant="cost"
              >
                <WandSparkles aria-hidden="true" className="h-4 w-4" />
                AI 분석 실행
              </SubmitButton>
            </form>
            <ManuscriptExportButton
              label="전체 내보내기"
              projectId={projectId}
              size="md"
            />
            <form action={createAndOpenManuscript}>
              <SubmitButton pendingText="챕터 만드는 중">
                <FilePlus2 aria-hidden="true" className="h-4 w-4" />
                새 챕터
              </SubmitButton>
            </form>
          </div>
        </div>

        <section className="grid gap-4 md:grid-cols-4">
          <MetricCard label="챕터" value={`${manuscripts.length}`} />
          <MetricCard label="글자 수" value={formatNumber(totalCharacters)} />
          <MetricCard label="인물" value={`${latestRun?._count.characters ?? 0}`} />
          <MetricCard
            label="사건"
            value={`${latestRun?._count.timelineEvents ?? 0}`}
          />
        </section>

        <section className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--line)] bg-white px-4 py-3">
          <BarChart3
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[var(--accent)]"
          />
          {latestRun ? (
            <>
              <p className="min-w-0 flex-1 text-sm leading-6 text-[var(--muted)]">
                <span className="font-bold text-[var(--foreground)]">
                  최근 분석 ({formatDate(latestRun.createdAt)})
                </span>{" "}
                — {latestRun.summary}
              </p>
              <Link
                className="shrink-0 text-sm font-bold text-[var(--accent)]"
                href={`/projects/${projectId}/analysis`}
              >
                리포트 열기 →
              </Link>
            </>
          ) : (
            <p className="text-sm text-[var(--muted)]">
              아직 저장된 분석 결과가 없습니다. 챕터를 쓴 뒤 AI 분석을 실행해
              보세요.
            </p>
          )}
        </section>

        <ManuscriptSearch projectId={projectId} />

        {manuscripts.length === 0 ? (
          <EmptyState title="챕터가 없습니다">
            <form action={createAndOpenManuscript}>
              <SubmitButton className="mt-4" pendingText="챕터 만드는 중">
                <FilePlus2 aria-hidden="true" className="h-4 w-4" />
                첫 챕터 만들기
              </SubmitButton>
            </form>
          </EmptyState>
        ) : (
          <section className="overflow-hidden rounded-lg border border-[var(--line)] bg-white">
            <div className="grid grid-cols-[90px_1fr_120px_150px_170px] border-b border-[var(--line)] bg-[#eef2ef] px-4 py-3 text-xs font-bold text-[#59625d] max-lg:hidden">
              <span>번호</span>
              <span>제목</span>
              <span>글자 수</span>
              <span>수정일</span>
              <span />
            </div>
            <div className="divide-y divide-[var(--line)]">
              {manuscripts.map((manuscript) => (
                <article
                  className="grid gap-4 px-4 py-4 lg:grid-cols-[90px_1fr_120px_150px_170px] lg:items-center"
                  key={manuscript.id}
                >
                  <span className="text-sm font-bold">{manuscript.chapterNumber}</span>
                  <div>
                    <h2 className="font-semibold">{manuscript.title}</h2>
                    {manuscript.memo ? (
                      <p className="mt-1 line-clamp-1 text-sm text-[var(--muted)]">
                        {manuscript.memo}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-sm text-[#59625d]">
                    {formatNumber(manuscript.characterCount)}
                  </span>
                  <span className="text-sm text-[#59625d]">
                    {formatDate(manuscript.updatedAt)}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-[var(--line)] px-3 text-sm font-semibold"
                      href={`/projects/${projectId}/write?manuscriptId=${manuscript.id}`}
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                      쓰기
                    </Link>
                    <ManuscriptExportButton
                      label="내보내기"
                      manuscriptId={manuscript.id}
                      projectId={projectId}
                    />
                    <form action={deleteManuscript}>
                      <input name="projectId" type="hidden" value={projectId} />
                      <input name="manuscriptId" type="hidden" value={manuscript.id} />
                      <SubmitButton pendingText="삭제 중" variant="danger">
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                        삭제
                      </SubmitButton>
                    </form>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </ProjectWorkspaceFrame>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-white p-5">
      <p className="text-sm font-semibold text-[var(--muted)]">{label}</p>
      <p className="mt-3 text-2xl font-bold text-[#1d2320]">{value}</p>
    </div>
  );
}

function meaningfulProjectText(value: string | null) {
  const text = value?.trim() ?? "";

  if (!text || text.length < 2 || /^ㅇ+$/.test(text)) {
    return null;
  }

  return text;
}
