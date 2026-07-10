import { FilePlus2, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createBlankManuscript, deleteManuscript } from "@/app/actions";
import { EmptyState } from "@/components/empty-state";
import { ManuscriptExportButton } from "@/components/manuscript-export-button";
import { ManuscriptSearch } from "@/components/manuscript-search";
import { ProjectWorkspaceFrame } from "@/components/project-workspace-frame";
import { SubmitButton } from "@/components/submit-button";
import { getManuscriptSummaries } from "@/lib/data";
import { formatDate, formatNumber } from "@/lib/format";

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

  const manuscripts = await getManuscriptSummaries(projectId);
  const totalCharacters = manuscripts.reduce(
    (sum, manuscript) => sum + manuscript.characterCount,
    0,
  );

  return (
    <ProjectWorkspaceFrame
      companion={
        <ManuscriptCompanion
          manuscriptCount={manuscripts.length}
          projectId={projectId}
          totalCharacters={totalCharacters}
        />
      }
      companionTitle="원고 현황"
      eyebrow="원고"
      meta={`${manuscripts.length}개 챕터 · ${formatNumber(totalCharacters)}자`}
      pageKey="manuscripts"
      projectId={projectId}
      title="챕터 목록"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap justify-end gap-2">
          <ManuscriptExportButton
            label="전체 내보내기"
            projectId={projectId}
            size="md"
          />
          <form action={createAndOpenManuscript}>
            <SubmitButton pendingText="원고 만드는 중">
              <FilePlus2 aria-hidden="true" className="h-4 w-4" />
              새 원고
            </SubmitButton>
          </form>
        </div>

        <ManuscriptSearch projectId={projectId} />

        {manuscripts.length === 0 ? (
          <EmptyState title="원고가 비어 있습니다">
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

function ManuscriptCompanion({
  manuscriptCount,
  projectId,
  totalCharacters,
}: {
  manuscriptCount: number;
  projectId: string;
  totalCharacters: number;
}) {
  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-md bg-[var(--panel-soft)] p-3">
        <p className="text-xs font-bold text-[var(--accent)]">챕터</p>
        <p className="mt-1 text-2xl font-bold">{manuscriptCount}</p>
      </div>
      <div className="rounded-md bg-[var(--panel-soft)] p-3">
        <p className="text-xs font-bold text-[var(--accent)]">총 글자 수</p>
        <p className="mt-1 text-2xl font-bold">{formatNumber(totalCharacters)}</p>
      </div>
      <Link
        className="flex h-10 items-center justify-center rounded-md border border-[var(--line)] font-semibold"
        href={`/projects/${projectId}/write`}
      >
        집필 화면으로 이동
      </Link>
    </div>
  );
}
