import { notFound } from "next/navigation";
import { RelationshipMapEditor } from "@/components/relationship/relationship-map-editor";
import { ProjectWorkspaceFrame } from "@/components/project-workspace-frame";
import { getProject, getRelationshipMap } from "@/lib/data";
import { RELATIONSHIP_EDITOR_V2 } from "@/lib/feature-flags";

export default async function RelationshipsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const [project, relationshipMap] = await Promise.all([
    getProject(projectId),
    getRelationshipMap(projectId),
  ]);

  if (!project) {
    notFound();
  }

  return (
    <ProjectWorkspaceFrame
      companion={
        RELATIONSHIP_EDITOR_V2 ? undefined : (
          <RelationshipMapCompanion
            edgeCount={relationshipMap.edges.length}
            nodeCount={relationshipMap.nodes.length}
          />
        )
      }
      companionTitle="관계도 요약"
      defaultLayout={RELATIONSHIP_EDITOR_V2 ? "wide" : "splitLeft"}
      meta={`${relationshipMap.nodes.length}명 · ${relationshipMap.edges.length}개 관계`}
      pageKey="relationships"
      projectId={projectId}
      title="인물 관계도"
    >
      <RelationshipMapEditor initialMap={relationshipMap} projectId={projectId} />
    </ProjectWorkspaceFrame>
  );
}

function RelationshipMapCompanion({
  edgeCount,
  nodeCount,
}: {
  edgeCount: number;
  nodeCount: number;
}) {
  return (
    <div className="space-y-3 text-sm leading-6">
      <div className="rounded-md border border-[var(--line)] p-3">
        <p className="text-xs font-bold text-[var(--accent)]">현재 관계도</p>
        <p className="mt-1 text-2xl font-bold">{nodeCount}</p>
        <p className="text-xs font-semibold text-[var(--muted)]">
          인물 · 관계 {edgeCount}개
        </p>
      </div>
    </div>
  );
}
