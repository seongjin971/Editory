import { notFound } from "next/navigation";
import { WritingWorkspace } from "@/components/writing-workspace";
import {
  getLatestAnalysis,
  getManuscript,
  getManuscriptSummaries,
  getNextChapterNumber,
  getProject,
} from "@/lib/data";

export default async function WritePage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ manuscriptId?: string }>;
}) {
  const { projectId } = await params;
  const { manuscriptId } = await searchParams;
  const [project, manuscripts, latestAnalysis, nextChapterNumber] = await Promise.all([
    getProject(projectId),
    getManuscriptSummaries(projectId),
    getLatestAnalysis(projectId, "project"),
    getNextChapterNumber(projectId),
  ]);

  if (!project) {
    notFound();
  }

  // 랜딩이 쓰기이므로, 명시된 챕터가 없으면 최근 수정한 챕터로 이어 쓴다.
  const latestEditedManuscriptId =
    manuscripts.length > 0
      ? [...manuscripts].sort(
          (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
        )[0].id
      : null;
  const initialManuscriptId =
    manuscriptId && manuscripts.some((manuscript) => manuscript.id === manuscriptId)
      ? manuscriptId
      : latestEditedManuscriptId;
  const initialManuscript = initialManuscriptId
    ? await getManuscript(projectId, initialManuscriptId)
    : null;
  const workspaceKey = project.id;

  return (
    <WritingWorkspace
      initialManuscript={
        initialManuscript
          ? {
              id: initialManuscript.id,
              chapterNumber: initialManuscript.chapterNumber,
              title: initialManuscript.title,
              body: initialManuscript.body,
              contentHtml: initialManuscript.contentHtml,
              contentJson: initialManuscript.contentJson,
              editorSettings: initialManuscript.editorSettings,
              memo: initialManuscript.memo,
              revision: initialManuscript.revision,
              updatedAt: initialManuscript.updatedAt.toISOString(),
            }
          : null
      }
      key={workspaceKey}
      manuscripts={manuscripts.map((manuscript) => ({
        id: manuscript.id,
        chapterNumber: manuscript.chapterNumber,
        title: manuscript.title,
        characterCount: manuscript.characterCount,
        updatedAt: manuscript.updatedAt.toISOString(),
      }))}
      insight={
        latestAnalysis
          ? {
              beats: latestAnalysis.storyBeats.map((beat) => ({
                conflict: beat.conflict,
                id: beat.id,
                sourceChapterTitle: beat.sourceChapterTitle,
                title: beat.title,
                summary: beat.summary,
              })),
              characters: latestAnalysis.characters.map((character) => ({
                arcSummary: character.arcSummary,
                desire: character.desire,
                id: character.id,
                importanceScore: character.importanceScore,
                name: character.name,
                role: character.role,
              })),
              timeline: latestAnalysis.timelineEvents.map((event) => ({
                characters: event.characters,
                chronologicalOrder: event.chronologicalOrder,
                confidence: event.confidence,
                description: event.description,
                estimatedTimeLabel: event.estimatedTimeLabel,
                id: event.id,
                location: event.location,
                narrativeOrder: event.narrativeOrder,
                title: event.title,
              })),
              eventWeights: latestAnalysis.eventWeights.map((weight) => ({
                category: weight.category,
                diagnosis: weight.diagnosis,
                id: weight.id,
                percentage: weight.percentage,
              })),
              issues: latestAnalysis.issues.map((issue) => ({
                description: issue.description,
                id: issue.id,
                severity: issue.severity,
                type: issue.type,
              })),
              recommendations: latestAnalysis.recommendations,
            }
          : null
      }
      nextChapterNumber={nextChapterNumber}
      projectId={project.id}
    />
  );
}
