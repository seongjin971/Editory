import { redirect } from "next/navigation";

// 개요 페이지는 원고 페이지(/manuscripts)로 흡수되었고, 프로젝트 진입은
// "이어 쓰기" 흐름에 맞춰 쓰기 페이지로 보낸다. (되돌리려면 git 히스토리의
// 이전 ProjectOverviewPage를 복원하면 된다.)
export default async function ProjectRootPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  redirect(`/projects/${projectId}/write`);
}
