"use client";

import { useParams } from "next/navigation";
import { ProjectWorkspaceFrame } from "@/components/project-workspace-frame";

export default function AnalysisLoading() {
  const params = useParams();
  const projectIdParam = params?.projectId;
  const projectId =
    typeof projectIdParam === "string"
      ? projectIdParam
      : Array.isArray(projectIdParam)
        ? projectIdParam[0] ?? "loading"
        : "loading";

  return (
    <ProjectWorkspaceFrame
      companion={<ReportCompanionSkeleton />}
      companionSticky
      companionTitle="리포트 목차"
      meta={<div className="h-4 w-72 animate-pulse rounded bg-[#e8eeeb]" />}
      pageKey="analysis"
      projectId={projectId}
      title="분석 리포트"
    >
      <div
        aria-busy="true"
        aria-label="분석 리포트 불러오는 중"
        className="space-y-4"
        role="status"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex h-12 w-64 animate-pulse rounded-lg bg-[#e8eeeb] p-1" />
          <div className="h-10 w-44 animate-pulse rounded-md bg-[#f1e7c8]" />
        </div>

        <section className="rounded-lg border border-[var(--line)] bg-white p-6">
          <div className="h-5 w-48 animate-pulse rounded bg-[#e8eeeb]" />
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            <div className="h-24 animate-pulse rounded-md bg-[#f1f4f2]" />
            <div className="h-24 animate-pulse rounded-md bg-[#f1f4f2]" />
            <div className="h-24 animate-pulse rounded-md bg-[#f1f4f2]" />
          </div>
        </section>

        <section className="h-72 animate-pulse rounded-lg border border-[var(--line)] bg-white" />
      </div>
    </ProjectWorkspaceFrame>
  );
}

function ReportCompanionSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-2.5">
      {Array.from({ length: 9 }, (_, index) => (
        <div
          className="h-11 animate-pulse rounded-md bg-[#f1f4f2]"
          key={index}
        />
      ))}
    </div>
  );
}
