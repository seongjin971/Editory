import { WandSparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { analyzeProject } from "@/app/actions";
import { Badge } from "@/components/badge";
import { EmptyState } from "@/components/empty-state";
import { ProjectWorkspaceFrame } from "@/components/project-workspace-frame";
import { SubmitButton } from "@/components/submit-button";
import { ANALYSIS_DAILY_QUOTA_EXCEEDED_MESSAGE } from "@/lib/analysis/quota";
import { getLatestAnalysis, getProjectOverview } from "@/lib/data";
import { formatDate, formatNumber } from "@/lib/format";
import {
  diagnosisClass,
  issueTypeLabels,
  roleLabels,
  severityClass,
  severityLabels,
} from "@/lib/labels";

export default async function AnalysisPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams?: Promise<{
    analysisError?: string | string[];
    scope?: string | string[];
  }>;
}) {
  const { projectId } = await params;
  const query = searchParams ? await searchParams : {};
  const requestedScope = Array.isArray(query.scope) ? query.scope[0] : query.scope;
  const requestedAnalysisError = Array.isArray(query.analysisError)
    ? query.analysisError[0]
    : query.analysisError;
  const analysisScope = requestedScope === "chapter" ? "chapter" : "project";
  const analysisError =
    requestedAnalysisError === "quota"
      ? ANALYSIS_DAILY_QUOTA_EXCEEDED_MESSAGE
      : null;
  const [analysis, project] = await Promise.all([
    getLatestAnalysis(projectId, analysisScope),
    getProjectOverview(projectId),
  ]);
  const analysisScopeLabel = analysisScope === "chapter" ? "챕터" : "전체";
  const analysisTargetLabel =
    analysisScope === "chapter"
      ? analysis?.manuscript
        ? `${analysis.manuscript.chapterNumber}. ${analysis.manuscript.title}`
        : "대상 챕터 정보 없음"
      : "전체 원고";
  const totalCharacterCount =
    project?.manuscripts.reduce(
      (sum, manuscript) => sum + manuscript.characterCount,
      0,
    ) ?? 0;
  const eventWeights =
    analysis
      ? analysis.eventWeights.map((weight) => ({
          ...weight,
          displayCharacterCount: displayWeightCharacterCount(weight, totalCharacterCount),
        }))
      : [];
  const softenedRecommendations =
    analysis?.recommendations.map((recommendation) =>
      softenRecommendation(recommendation),
    ) ?? [];
  const priorityRecommendations = softenedRecommendations.slice(0, 3);
  const characterArcTracks = analysis
    ? buildCharacterArcTracks(analysis.characters, analysis.storyBeats)
    : [];

  return (
    <ProjectWorkspaceFrame
      companion={
        analysis ? (
          <ReportCompanion
            characterCount={analysis.characters.length}
            clicheCount={analysis.cliches.length}
            issueCount={analysis.issues.length}
            recommendationCount={softenedRecommendations.length}
            similarWorkCount={analysis.similarWorks.length}
            storyBeatCount={analysis.storyBeats.length}
            timelineCount={analysis.timelineEvents.length}
          />
        ) : undefined
      }
      companionTitle="리포트 목차"
      meta={
        analysis
          ? `${analysisScopeLabel} · ${formatDate(
              analysis.createdAt,
            )} 생성 · ${
              analysisScope === "chapter" ? "대상 챕터" : "대상"
            }: ${analysisTargetLabel}`
          : `${analysisScopeLabel} 분석 결과 없음`
      }
      pageKey="analysis"
      projectId={projectId}
      title="분석 리포트"
    >
      <div className="space-y-5">
        <nav
          aria-label="분석 리포트 범위"
          className="flex w-fit rounded-lg border border-[var(--line)] bg-white p-1"
        >
          <Link
            aria-current={analysisScope === "project" ? "page" : undefined}
            className={
              analysisScope === "project"
                ? "rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
                : "rounded-md px-4 py-2 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--panel-soft)]"
            }
            href={`/projects/${projectId}/analysis?scope=project`}
          >
            전체 리포트
          </Link>
          <Link
            aria-current={analysisScope === "chapter" ? "page" : undefined}
            className={
              analysisScope === "chapter"
                ? "rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
                : "rounded-md px-4 py-2 text-sm font-semibold text-[var(--muted)] transition hover:bg-[var(--panel-soft)]"
            }
            href={`/projects/${projectId}/analysis?scope=chapter`}
          >
            챕터 리포트
          </Link>
        </nav>

        <div className="flex justify-end">
          {analysisScope === "project" ? (
            <form action={analyzeProject}>
              <input name="projectId" type="hidden" value={projectId} />
              <SubmitButton
                confirmMessage={"AI 분석을 실행할까요?\n\nAI 분석에는 OpenAI API 비용이 발생할 수 있습니다. 한도 5달러 환경에서는 필요한 경우에만 실행하세요."}
                pendingText="분석 중"
                variant="cost"
              >
                <WandSparkles aria-hidden="true" className="h-4 w-4" />
                AI 분석 다시 실행
              </SubmitButton>
            </form>
          ) : (
            <p className="text-sm text-[var(--muted)]">
              챕터 분석은 쓰기 화면의 분석 메뉴에서 실행할 수 있습니다.{" "}
              <Link
                className="font-semibold text-[var(--accent)] underline underline-offset-4"
                href={`/projects/${projectId}/write`}
              >
                쓰기 화면으로 이동
              </Link>
            </p>
          )}
        </div>

        {analysisError ? (
          <div
            className="rounded-lg border border-[#efcaca] bg-[#fff7f7] px-4 py-3 text-sm font-semibold text-[var(--danger)]"
            role="alert"
          >
            {analysisError}
          </div>
        ) : null}

        {!analysis ? (
          <EmptyState title="분석 리포트가 없습니다">
            원고를 저장한 뒤 AI 분석을 실행하면 구조화된 결과가 이곳에 표시됩니다.
          </EmptyState>
        ) : (
          <>
            {priorityRecommendations.length > 0 ? (
              <ReportSection
                eyebrow="먼저 보면 좋은 부분"
                tone="soft"
                title="우선 다듬기 3가지"
              >
                <ol className="mt-4 grid gap-3 md:grid-cols-3">
                  {priorityRecommendations.map((recommendation, index) => (
                    <li
                      className="rounded-md border border-[var(--line)] bg-white p-4 text-sm leading-6 text-[#34413b]"
                      key={recommendation}
                    >
                      <span className="mb-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-white">
                        {index + 1}
                      </span>
                      <p>{recommendation}</p>
                    </li>
                  ))}
                </ol>
              </ReportSection>
            ) : null}

            <ReportSection id="report-summary" title="전체 요약">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--muted)]">분석 출처</span>
                <div className="flex flex-wrap gap-2">
                  <Badge className={providerClass(analysis.metadata?.provider)}>
                    {providerLabel(analysis.metadata?.provider)}
                  </Badge>
                  {analysis.metadata?.model ? (
                    <Badge>{analysis.metadata.model}</Badge>
                  ) : null}
                </div>
              </div>
              <p className="mt-3 leading-7 text-[#34413b]">{analysis.summary}</p>
            </ReportSection>

            <ReportSection id="report-story-beats" title="핵심 사건 목록">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[var(--muted)]">읽는 순서 기준</span>
                <Badge>{analysis.storyBeats.length}개 전체</Badge>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {analysis.storyBeats.map((beat) => (
                  <article
                    className="rounded-md border border-[var(--line)] p-4"
                    key={beat.id}
                  >
                    <div className="flex items-center gap-2">
                      <Badge>{beat.beatOrder}</Badge>
                      <h3 className="font-semibold">{beat.title}</h3>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
                      {beat.summary}
                    </p>
                  </article>
                ))}
              </div>
            </ReportSection>

                <ReportSection id="report-timeline" title="타임라인">
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="bg-[#eef2ef] text-xs text-[#59625d]">
                        <tr>
                          <th className="px-3 py-3">시간순</th>
                          <th className="px-3 py-3">서술순</th>
                          <th className="px-3 py-3">시점</th>
                          <th className="px-3 py-3">사건</th>
                          <th className="px-3 py-3">원인</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {analysis.timelineEvents.map((event) => (
                          <tr key={event.id}>
                            <td className="px-3 py-3 font-semibold">
                              {event.chronologicalOrder}
                            </td>
                            <td className="px-3 py-3">{event.narrativeOrder}</td>
                            <td className="px-3 py-3">{event.estimatedTimeLabel}</td>
                            <td className="px-3 py-3">{event.title}</td>
                            <td className="px-3 py-3 text-[var(--muted)]">
                              {event.cause}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </ReportSection>

                <ReportSection id="report-characters" title="인물 분석">
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    {analysis.characters.map((character) => (
                      <article
                        className="rounded-md border border-[var(--line)] p-4"
                        key={character.id}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-bold">{character.name}</h3>
                            <p className="mt-1 text-sm text-[var(--muted)]">
                              {roleLabels[character.role] ?? character.role}
                            </p>
                          </div>
                          <Badge>{character.importanceScore}</Badge>
                        </div>
                        <p className="mt-3 text-sm leading-6 text-[#34413b]">
                          욕망: {character.desire || "분석 결과 없음"}
                        </p>
                        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                          약점: {character.weakness || "분석 결과 없음"}
                        </p>
                        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                          갈등: {character.conflict || "분석 결과 없음"}
                        </p>
                      </article>
                    ))}
                  </div>
                </ReportSection>

                <ReportSection id="report-event-weights" title="사건별 글 비중">
                  <div className="mt-4 space-y-3">
                    {eventWeights.map((weight) => (
                      <div key={weight.id}>
                        <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                          <span className="font-semibold">{weight.category}</span>
                          <span className="text-[var(--muted)]">
                            약 {formatNumber(weight.displayCharacterCount)}자 · 추정{" "}
                            {weight.percentage}%
                          </span>
                        </div>
                        <div className="h-3 overflow-hidden rounded-full bg-[#e6ebe8]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.min(100, weight.percentage)}%` }}
                          />
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Badge className={diagnosisClass(weight.diagnosis)}>
                            {weight.diagnosis}
                          </Badge>
                          <p className="text-sm text-[var(--muted)]">
                            {weight.recommendation}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </ReportSection>

                <ReportSection id="report-character-arcs" title="인물 아크">
                  <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                    비트별 등장 여부와 갈등/회복 단어를 바탕으로 상승, 하강, 흔들림을
                    추정한 시각화입니다.
                  </p>
                  <div className="mt-4 space-y-4">
                    {characterArcTracks.map((track) => (
                      <article className="rounded-md bg-[#f7f9f7] p-4" key={track.id}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-semibold">{track.name}</h3>
                              <Badge className={arcTrendClass(track.trend)}>
                                {track.trend}
                              </Badge>
                            </div>
                            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                              {track.arcSummary}
                            </p>
                          </div>
                          <span className="text-xs font-bold text-[var(--accent)]">
                            등장 비트 {track.appearanceCount}개
                          </span>
                        </div>
                        <ArcGraph points={track.points} />
                      </article>
                    ))}
                  </div>
                </ReportSection>

            <ReportSection id="report-issues" title="설정 충돌">
              {analysis.issues.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--muted)]">
                  현재 감지된 충돌 후보가 없습니다.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {analysis.issues.map((issue) => (
                    <article
                      className="rounded-md border border-[var(--line)] p-4"
                      key={issue.id}
                    >
                      <div className="flex flex-wrap gap-2">
                        <Badge className={severityClass(issue.severity)}>
                          {severityLabels[issue.severity] ?? issue.severity}
                        </Badge>
                        <Badge>{issueTypeLabels[issue.type] ?? issue.type}</Badge>
                      </div>
                      <p className="mt-3 text-sm leading-6">{issue.description}</p>
                      <p className="mt-2 text-sm text-[var(--muted)]">
                        {issue.suggestion}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </ReportSection>

            <ReportSection id="report-cliches" title="클리셰·진부한 표현">
              {analysis.cliches.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--muted)]">
                  현재 감지된 클리셰 후보가 없습니다.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {analysis.cliches.map((cliche, index) => (
                    <article
                      className="rounded-md border border-[var(--line)] p-4"
                      key={`${index}-${cliche.trope}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={severityClass(cliche.severity)}>
                          {severityLabels[cliche.severity] ?? cliche.severity}
                        </Badge>
                        <h3 className="font-semibold">{cliche.trope}</h3>
                      </div>
                      <p className="mt-3 text-sm leading-6">{cliche.description}</p>
                      <p className="mt-2 text-sm text-[var(--muted)]">{cliche.suggestion}</p>
                    </article>
                  ))}
                </div>
              )}
            </ReportSection>

            <ReportSection id="report-similar-works" title="양산형 유사 전개 진단">
              <p className="mt-3 rounded-md bg-[#fff6df] px-4 py-3 text-sm leading-6 text-[#7a4b12]">
                실제 표절 검사가 아니라 AI의 연상 기반 참고용입니다. 특정 작품이 아닌 장르 전형을 보여줍니다.
              </p>
              {analysis.similarWorks.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--muted)]">
                  현재 감지된 양산형 유사 전개 후보가 없습니다.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {analysis.similarWorks.map((work, index) => (
                    <article
                      className="rounded-md border border-[var(--line)] p-4"
                      key={`${index}-${work.pattern}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className={severityClass(work.similarity)}>
                          {severityLabels[work.similarity] ?? work.similarity}
                        </Badge>
                        <h3 className="font-semibold">{work.pattern}</h3>
                      </div>
                      <p className="mt-3 text-sm leading-6">{work.sharedElements}</p>
                      <p className="mt-2 text-sm text-[var(--muted)]">{work.differentiation}</p>
                    </article>
                  ))}
                </div>
              )}
            </ReportSection>

            <ReportSection id="report-recommendations" title="다듬어보면 좋은 제안">
              <ul className="mt-4 space-y-2 text-sm leading-6 text-[#34413b]">
                {softenedRecommendations.map((recommendation, index) => (
                  <li
                    className="rounded-md bg-[#f7f9f7] px-4 py-3"
                    key={`${index}-${recommendation}`}
                  >
                    {recommendation}
                  </li>
                ))}
              </ul>
            </ReportSection>
          </>
        )}
      </div>
    </ProjectWorkspaceFrame>
  );
}

function ReportSection({
  children,
  eyebrow,
  id,
  title,
  tone = "default",
}: {
  children: ReactNode;
  eyebrow?: string;
  id?: string;
  title: string;
  tone?: "default" | "soft";
}) {
  const className =
    tone === "soft"
      ? "rounded-lg border border-[#d9e7e4] bg-[#f7fbf9]"
      : "rounded-lg border border-[var(--line)] bg-white";

  return (
    <details className={`${className} scroll-mt-6`} id={id} open>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-6 [&::-webkit-details-marker]:hidden">
        <div>
          {eyebrow ? (
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
              {eyebrow}
            </p>
          ) : null}
          <h2 className="text-lg font-bold">{title}</h2>
        </div>
        <span className="shrink-0 rounded-full bg-[var(--panel-soft)] px-2.5 py-1 text-xs font-bold text-[var(--muted)]">
          접기/펼치기
        </span>
      </summary>
      <div className="px-6 pb-6">{children}</div>
    </details>
  );
}

function providerLabel(provider: string | undefined) {
  if (provider === "openai") {
    return "OpenAI";
  }

  if (provider === "mock") {
    return "Mock";
  }

  return "출처 확인 필요";
}

function providerClass(provider: string | undefined) {
  if (provider === "openai") {
    return "bg-[#e4f1ec] text-[#256044]";
  }

  if (provider === "mock") {
    return "bg-[#fff6df] text-[#7a4b12]";
  }

  return "bg-[#e9eef2] text-[#40515f]";
}

function displayWeightCharacterCount(
  weight: { characterCount: number; percentage: number },
  totalCharacterCount: number,
) {
  if (totalCharacterCount > 0 && weight.characterCount < 100) {
    return Math.round((totalCharacterCount * clampPercent(weight.percentage)) / 100);
  }

  return Math.max(0, Math.round(weight.characterCount));
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(100, Math.max(0, value));
}

type ArcPoint = {
  active: boolean;
  beatOrder: number;
  score: number;
  title: string;
  x: number;
  y: number;
};

type ArcTrend = "상승" | "하강" | "흔들림";

function buildCharacterArcTracks(
  characters: Array<{
    arcSummary: string;
    id: string;
    importanceScore: number;
    name: string;
  }>,
  storyBeats: Array<{
    beatOrder: number;
    conflict: string;
    involvedCharacters: string[];
    outcome: string;
    summary: string;
    title: string;
  }>,
) {
  return characters.slice(0, 6).map((character) => {
    let currentScore = 50;
    const points = storyBeats.map((beat, index) => {
      const active = beat.involvedCharacters.some((name) =>
        isSameCharacterName(name, character.name),
      );

      if (active) {
        currentScore = scoreArcBeat(beat);
      }

      const x =
        storyBeats.length <= 1 ? 50 : 8 + (index / (storyBeats.length - 1)) * 84;
      const score = clampScore(currentScore);

      return {
        active,
        beatOrder: beat.beatOrder,
        score,
        title: beat.title,
        x,
        y: 100 - score,
      };
    });
    const activePoints = points.filter((point) => point.active);
    const firstScore = activePoints[0]?.score ?? points[0]?.score ?? 50;
    const lastScore =
      activePoints[activePoints.length - 1]?.score ?? points[points.length - 1]?.score ?? 50;
    const delta = lastScore - firstScore;

    return {
      arcSummary: character.arcSummary,
      appearanceCount: activePoints.length,
      id: character.id,
      name: character.name,
      points,
      trend: delta > 10 ? "상승" as const : delta < -10 ? "하강" as const : "흔들림" as const,
    };
  });
}

function scoreArcBeat(beat: {
  conflict: string;
  outcome: string;
  summary: string;
}) {
  const text = `${beat.summary} ${beat.conflict} ${beat.outcome}`;
  const positiveWords = [
    "회복",
    "결심",
    "성장",
    "성공",
    "해결",
    "발견",
    "신뢰",
    "희망",
    "구원",
    "연대",
    "선택",
    "이해",
  ];
  const negativeWords = [
    "죽음",
    "상실",
    "충돌",
    "갈등",
    "실패",
    "의심",
    "위협",
    "배신",
    "폭력",
    "공포",
    "고립",
    "붕괴",
    "상처",
    "악몽",
  ];
  const positiveScore = countKeywordHits(text, positiveWords) * 10;
  const negativeScore = countKeywordHits(text, negativeWords) * 9;

  return clampScore(50 + positiveScore - negativeScore);
}

function countKeywordHits(text: string, keywords: string[]) {
  return keywords.reduce((count, keyword) => count + (text.includes(keyword) ? 1 : 0), 0);
}

function clampScore(value: number) {
  if (!Number.isFinite(value)) {
    return 50;
  }

  return Math.min(92, Math.max(8, value));
}

function isSameCharacterName(sourceName: string, targetName: string) {
  const source = sourceName.trim().toLowerCase();
  const target = targetName.trim().toLowerCase();

  if (!source || !target) {
    return false;
  }

  return source === target || (target.length >= 2 && source.includes(target)) || (source.length >= 2 && target.includes(source));
}

function arcTrendClass(trend: ArcTrend) {
  if (trend === "상승") {
    return "bg-[#e4f1ec] text-[#256044]";
  }

  if (trend === "하강") {
    return "bg-[#fdeaea] text-[#8c3030]";
  }

  return "bg-[#e9eef2] text-[#40515f]";
}

function ArcGraph({ points }: { points: ArcPoint[] }) {
  const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");

  return (
    <div className="mt-4">
      <div className="grid grid-cols-[44px_minmax(0,1fr)] gap-3">
        <div className="flex h-28 flex-col justify-between text-[11px] font-semibold text-[var(--muted)]">
          <span>상승</span>
          <span>흔들림</span>
          <span>하강</span>
        </div>
        <div className="relative h-28 rounded-md border border-[var(--line)] bg-white p-2">
          <svg
            aria-hidden="true"
            className="h-full w-full overflow-visible"
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
          >
            <line stroke="#e6ebe8" strokeWidth="1" x1="0" x2="100" y1="20" y2="20" />
            <line stroke="#e6ebe8" strokeWidth="1" x1="0" x2="100" y1="50" y2="50" />
            <line stroke="#e6ebe8" strokeWidth="1" x1="0" x2="100" y1="80" y2="80" />
            <polyline
              fill="none"
              points={polyline}
              stroke="var(--accent)"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
            />
            {points.map((point) => (
              <circle
                cx={point.x}
                cy={point.y}
                fill={point.active ? "var(--accent)" : "#cbd4cf"}
                key={`${point.beatOrder}-${point.title}`}
                r={point.active ? 3.8 : 2.4}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </div>
      </div>
      <div className="mt-2 flex justify-between gap-2 text-[11px] font-semibold text-[var(--muted)]">
        <span>{points[0] ? `${points[0].beatOrder}번 비트` : "시작"}</span>
        <span>{points.at(-1) ? `${points.at(-1)?.beatOrder}번 비트` : "끝"}</span>
      </div>
    </div>
  );
}

function softenRecommendation(recommendation: string) {
  const softened = recommendation
    .trim()
    .replaceAll("하세요.", "해보면 좋겠습니다.")
    .replaceAll("하세요", "해보면 좋겠습니다")
    .replaceAll("하십시오.", "해보면 좋겠습니다.")
    .replaceAll("필요합니다.", "도움이 될 수 있습니다.");

  if (softened.startsWith("현재 원고의 장점을 살리면서")) {
    return softened;
  }

  return `현재 원고의 장점을 살리면서, ${softened}`;
}

function ReportCompanion({
  characterCount,
  clicheCount,
  issueCount,
  recommendationCount,
  similarWorkCount,
  storyBeatCount,
  timelineCount,
}: {
  characterCount: number;
  clicheCount: number;
  issueCount: number;
  recommendationCount: number;
  similarWorkCount: number;
  storyBeatCount: number;
  timelineCount: number;
}) {
  const items = [
    { href: "#report-summary", label: "전체 요약" },
    { href: "#report-story-beats", label: "핵심 사건", value: storyBeatCount },
    { href: "#report-timeline", label: "타임라인", value: timelineCount },
    { href: "#report-characters", label: "인물 분석", value: characterCount },
    { href: "#report-event-weights", label: "사건별 글 비중" },
    { href: "#report-character-arcs", label: "인물 아크" },
    { href: "#report-issues", label: "설정 충돌", value: issueCount },
    { href: "#report-cliches", label: "클리셰", value: clicheCount },
    { href: "#report-similar-works", label: "유사 전개", value: similarWorkCount },
    { href: "#report-recommendations", label: "다듬기 제안", value: recommendationCount },
  ];

  return (
    <nav aria-label="리포트 섹션">
      <ul className="space-y-1.5 text-sm">
        {items.map((item) => (
          <li key={item.href}>
            <a
              className="flex items-center justify-between rounded-md bg-[var(--panel-soft)] px-3 py-2 font-semibold transition hover:bg-[#e6eeea]"
              href={item.href}
            >
              <span>{item.label}</span>
              {typeof item.value === "number" ? (
                <span className="font-bold text-[var(--accent)]">{item.value}</span>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
