import "server-only";

import type { Prisma } from "@prisma/client";
import { getLocalDayStart } from "@/lib/analysis/quota";
import type { StoryAnalysis } from "@/lib/analysis/schema";
import { requireUser } from "@/lib/auth";
import { parseStringList } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { getOwnedProject, requireOwnedProject } from "@/lib/project-access";
import { parseRelationshipMapJson } from "@/lib/validation";

const MAX_ANALYSIS_RUNS_PER_PROJECT_SCOPE = 20;

type ManuscriptCharacterCountRow = {
  characterCount: bigint | number | null;
  id: string;
};

type ManuscriptQueryClient = Pick<Prisma.TransactionClient, "manuscript">;

async function getManuscriptCharacterCounts(projectId: string) {
  const rows = await prisma.$queryRaw<ManuscriptCharacterCountRow[]>`
      SELECT id, length(body) AS characterCount
      FROM Manuscript
      WHERE projectId = ${projectId} AND deletedAt IS NULL
  `;

  return new Map(
    rows.map((row) => [row.id, Number(row.characterCount ?? 0)]),
  );
}

export async function getDashboardProjects() {
  const user = await requireUser();
  const projects = await prisma.project.findMany({
    where: { deletedAt: null, ownerId: user.sub },
    orderBy: { updatedAt: "desc" },
    include: {
      _count: {
        select: {
          manuscripts: { where: { deletedAt: null } },
        },
      },
      analysisRuns: {
        where: {
          scope: "project",
          status: "completed",
        },
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          _count: {
            select: {
              characters: true,
              timelineEvents: true,
            },
          },
        },
      },
    },
  });

  return projects.map((project) => {
    const latestRun = project.analysisRuns[0];

    return {
      id: project.id,
      title: project.title,
      description: project.description,
      genre: project.genre,
      targetAudience: project.targetAudience,
      updatedAt: project.updatedAt,
      manuscriptCount: project._count.manuscripts,
      characterCount: latestRun?._count.characters ?? 0,
      eventCount: latestRun?._count.timelineEvents ?? 0,
    };
  });
}

export async function getProject(projectId: string) {
  return getOwnedProject(projectId);
}

export async function getProjectOverview(projectId: string) {
  const user = await requireUser();

  const [project, characterCounts] = await Promise.all([
    prisma.project.findFirst({
      where: {
        deletedAt: null,
        id: projectId,
        ownerId: user.sub,
      },
      select: {
        description: true,
        genre: true,
        id: true,
        targetAudience: true,
        title: true,
        manuscripts: {
          orderBy: { chapterNumber: "asc" },
          where: { deletedAt: null },
          select: {
            chapterNumber: true,
            id: true,
            memo: true,
            title: true,
            updatedAt: true,
          },
        },
        analysisRuns: {
          where: {
            scope: "project",
            status: "completed",
          },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            _count: {
              select: {
                storyBeats: true,
                timelineEvents: true,
                characters: true,
                eventWeights: true,
                issues: true,
              },
            },
          },
        },
      },
    }),
    getManuscriptCharacterCounts(projectId),
  ]);

  if (!project) {
    return null;
  }

  return {
    ...project,
    manuscripts: project.manuscripts.map((manuscript) => ({
      ...manuscript,
      characterCount: characterCounts.get(manuscript.id) ?? 0,
    })),
  };
}

export async function getManuscripts(projectId: string) {
  await requireOwnedProject(projectId);

  return prisma.manuscript.findMany({
    where: { deletedAt: null, projectId },
    orderBy: { chapterNumber: "asc" },
  });
}

export async function getManuscriptSummaries(projectId: string) {
  await requireOwnedProject(projectId);

  const [manuscripts, characterCounts] = await Promise.all([
    prisma.manuscript.findMany({
      where: { deletedAt: null, projectId },
      orderBy: { chapterNumber: "asc" },
      select: {
        chapterNumber: true,
        id: true,
        memo: true,
        title: true,
        updatedAt: true,
      },
    }),
    getManuscriptCharacterCounts(projectId),
  ]);

  return manuscripts.map((manuscript) => ({
    ...manuscript,
    characterCount: characterCounts.get(manuscript.id) ?? 0,
  }));
}

export async function getNextChapterNumber(
  projectId: string,
  transaction?: ManuscriptQueryClient,
) {
  if (!transaction) {
    await requireOwnedProject(projectId);
  }

  const client = transaction ?? prisma;
  const latest = await client.manuscript.findFirst({
    where: { deletedAt: null, projectId },
    orderBy: { chapterNumber: "desc" },
    select: { chapterNumber: true },
  });

  return (latest?.chapterNumber ?? 0) + 1;
}

export async function getManuscript(projectId: string, manuscriptId: string) {
  await requireOwnedProject(projectId);

  return prisma.manuscript.findFirst({
    where: {
      deletedAt: null,
      id: manuscriptId,
      projectId,
    },
  });
}

export async function getCharacterConcepts(projectId: string) {
  await requireOwnedProject(projectId);

  return prisma.characterConcept.findMany({
    where: { projectId },
    orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
  });
}

export async function getRelationshipMap(projectId: string) {
  const user = await requireUser();
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      ownerId: user.sub,
    },
    select: { relationshipMapJson: true },
  });

  return parseRelationshipMapJson(project?.relationshipMapJson);
}

export async function getLatestAnalysis(
  projectId: string,
  scope: "project" | "chapter",
) {
  await requireOwnedProject(projectId);

  const run = await prisma.analysisRun.findFirst({
    where: {
      projectId,
      scope,
      status: "completed",
    },
    orderBy: { createdAt: "desc" },
    include: {
      manuscript: {
        select: {
          chapterNumber: true,
          title: true,
        },
      },
      storyBeats: {
        orderBy: { beatOrder: "asc" },
      },
      timelineEvents: {
        orderBy: [{ chronologicalOrder: "asc" }, { narrativeOrder: "asc" }],
      },
      characters: {
        orderBy: { importanceScore: "desc" },
      },
      eventWeights: {
        orderBy: { id: "asc" },
      },
      issues: {
        orderBy: [{ severity: "desc" }, { id: "asc" }],
      },
    },
  });

  if (!run) {
    return null;
  }

  const raw = parseRawAnalysis(run.rawJson);
  const metadata = raw?.metadata ?? inferAnalysisMetadata(run);

  return {
    ...run,
    metadata,
    recommendations: raw?.recommendations ?? [],
    relationships: raw?.relationships ?? [],
    cliches: raw?.cliches ?? [],
    similarWorks: raw?.similarWorks ?? [],
    storyBeats: run.storyBeats.map((beat) => ({
      ...beat,
      involvedCharacters: parseStringList(beat.involvedCharactersJson),
    })),
    timelineEvents: run.timelineEvents.map((event) => ({
      ...event,
      characters: parseStringList(event.charactersJson),
    })),
  };
}

export async function saveAnalysisResult(input: {
  analysisRunId?: string | null;
  projectId: string;
  manuscriptId?: string | null;
  scope: "project" | "chapter";
  analysis: StoryAnalysis;
}) {
  const { analysisRunId, projectId, manuscriptId, scope, analysis } = input;

  return prisma.$transaction(async (tx) => {
    const runData = {
      projectId,
      manuscriptId: manuscriptId ?? null,
      scope,
      status: "completed",
      provider: analysis.metadata?.provider ?? "unknown",
      summary: analysis.summary,
      rawJson: JSON.stringify({
        metadata: analysis.metadata ?? null,
        recommendations: analysis.recommendations ?? [],
        relationships: analysis.relationships ?? [],
        cliches: analysis.cliches ?? [],
        similarWorks: analysis.similarWorks ?? [],
      }),
    };
    let run;

    if (analysisRunId) {
      const updated = await tx.analysisRun.updateMany({
        where: {
          id: analysisRunId,
          manuscriptId: manuscriptId ?? null,
          projectId,
          scope,
          status: "running",
        },
        data: runData,
      });

      if (updated.count !== 1) {
        throw new Error("Analysis quota reservation is no longer valid.");
      }

      run = await tx.analysisRun.findUniqueOrThrow({ where: { id: analysisRunId } });
    } else {
      run = await tx.analysisRun.create({ data: runData });
    }

    if (analysis.storyline.length > 0) {
      await tx.storyBeat.createMany({
        data: analysis.storyline.map((beat) => ({
          projectId,
          analysisRunId: run.id,
          beatOrder: beat.beatOrder,
          title: beat.title,
          summary: beat.summary,
          involvedCharactersJson: JSON.stringify(beat.involvedCharacters),
          conflict: beat.conflict,
          outcome: beat.outcome,
          sourceChapterTitle: beat.sourceChapterTitle,
        })),
      });
    }

    if (analysis.timeline.length > 0) {
      await tx.timelineEvent.createMany({
        data: analysis.timeline.map((event) => ({
          projectId,
          analysisRunId: run.id,
          chronologicalOrder: event.chronologicalOrder,
          narrativeOrder: event.narrativeOrder,
          estimatedTimeLabel: event.estimatedTimeLabel,
          title: event.title,
          description: event.description,
          charactersJson: JSON.stringify(event.characters),
          location: event.location,
          cause: event.cause,
          effect: event.effect,
          confidence: event.confidence,
        })),
      });
    }

    if (analysis.characters.length > 0) {
      await tx.characterProfile.createMany({
        data: analysis.characters.map((character) => ({
          projectId,
          analysisRunId: run.id,
          name: character.name,
          role: character.role,
          desire: character.desire,
          weakness: character.weakness,
          conflict: character.conflict,
          relationshipNotes: character.relationshipNotes,
          arcSummary: character.arcSummary,
          firstAppearanceChapter: character.firstAppearanceChapter,
          importanceScore: character.importanceScore,
        })),
      });
    }

    if (analysis.eventWeights.length > 0) {
      await tx.eventWeight.createMany({
        data: analysis.eventWeights.map((weight) => ({
          projectId,
          analysisRunId: run.id,
          category: weight.category,
          characterCount: weight.characterCount,
          percentage: weight.percentage,
          diagnosis: weight.diagnosis,
          recommendation: weight.recommendation,
        })),
      });
    }

    if (analysis.consistencyIssues.length > 0) {
      await tx.consistencyIssue.createMany({
        data: analysis.consistencyIssues.map((issue) => ({
          projectId,
          analysisRunId: run.id,
          severity: issue.severity,
          type: issue.type,
          description: issue.description,
          relatedChapter: issue.relatedChapter,
          suggestion: issue.suggestion,
        })),
      });
    }

    await pruneOldAnalysisRuns(tx, projectId, scope);

    return run;
  });
}

async function pruneOldAnalysisRuns(
  tx: Prisma.TransactionClient,
  projectId: string,
  scope: "project" | "chapter",
) {
  const keepRuns = await tx.analysisRun.findMany({
    where: {
      projectId,
      scope,
      status: { not: "running" },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
    take: MAX_ANALYSIS_RUNS_PER_PROJECT_SCOPE,
  });
  const keepIds = keepRuns.map((run) => run.id);

  if (keepIds.length < MAX_ANALYSIS_RUNS_PER_PROJECT_SCOPE) {
    return;
  }

  await tx.analysisRun.deleteMany({
    where: {
      projectId,
      scope,
      status: { not: "running" },
      createdAt: { lt: getLocalDayStart() },
      id: { notIn: keepIds },
    },
  });
}

type RawAnalysisSnapshot = {
  metadata: StoryAnalysis["metadata"] | null;
  recommendations: string[];
  relationships: StoryAnalysis["relationships"];
  cliches: StoryAnalysis["cliches"];
  similarWorks: StoryAnalysis["similarWorks"];
};

function parseRawAnalysis(rawJson: string): RawAnalysisSnapshot | null {
  try {
    const obj = JSON.parse(rawJson) as {
      metadata?: unknown;
      recommendations?: unknown;
      relationships?: unknown;
      cliches?: unknown;
      similarWorks?: unknown;
    };

    return {
      metadata: obj?.metadata as StoryAnalysis["metadata"] | null,
      recommendations: Array.isArray(obj?.recommendations)
        ? (obj.recommendations as string[])
        : [],
      relationships: parseRawRelationships(obj?.relationships),
      cliches: parseRawCliches(obj?.cliches),
      similarWorks: parseRawSimilarWorks(obj?.similarWorks),
    };
  } catch {
    return null;
  }
}

const relationshipTypes = new Set([
  "family",
  "ally",
  "hostile",
  "romance",
  "neutral",
]);

function parseRawRelationships(value: unknown): StoryAnalysis["relationships"] {
  if (!Array.isArray(value)) {
    return [];
  }

  const relationships: StoryAnalysis["relationships"] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const relationship = item as Record<string, unknown>;
    const type = relationship.type;

    if (
      typeof relationship.source !== "string" ||
      typeof relationship.target !== "string" ||
      typeof type !== "string" ||
      !relationshipTypes.has(type)
    ) {
      continue;
    }

    relationships.push({
      source: relationship.source,
      target: relationship.target,
      type: type as StoryAnalysis["relationships"][number]["type"],
      label:
        typeof relationship.label === "string"
          ? relationship.label.slice(0, 60)
          : "",
    });
  }

  return relationships;
}

const severityValues = new Set(["low", "medium", "high"]);

function parseRawCliches(value: unknown): StoryAnalysis["cliches"] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result: StoryAnalysis["cliches"] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const cliche = item as Record<string, unknown>;
    const severity = cliche.severity;

    if (
      typeof cliche.trope !== "string" ||
      typeof severity !== "string" ||
      !severityValues.has(severity)
    ) {
      continue;
    }

    result.push({
      trope: cliche.trope.slice(0, 60),
      severity: severity as StoryAnalysis["cliches"][number]["severity"],
      description:
        typeof cliche.description === "string" ? cliche.description.slice(0, 200) : "",
      suggestion:
        typeof cliche.suggestion === "string" ? cliche.suggestion.slice(0, 200) : "",
    });
  }

  return result;
}

function parseRawSimilarWorks(value: unknown): StoryAnalysis["similarWorks"] {
  if (!Array.isArray(value)) {
    return [];
  }

  const result: StoryAnalysis["similarWorks"] = [];

  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const work = item as Record<string, unknown>;
    const similarity = work.similarity;

    if (
      typeof work.pattern !== "string" ||
      typeof similarity !== "string" ||
      !severityValues.has(similarity)
    ) {
      continue;
    }

    result.push({
      pattern: work.pattern.slice(0, 60),
      similarity: similarity as StoryAnalysis["similarWorks"][number]["similarity"],
      sharedElements:
        typeof work.sharedElements === "string" ? work.sharedElements.slice(0, 200) : "",
      differentiation:
        typeof work.differentiation === "string"
          ? work.differentiation.slice(0, 200)
          : "",
    });
  }

  return result;
}

function inferAnalysisMetadata(run: {
  scope: string;
  summary: string;
}) {
  if (run.summary.includes("Mock")) {
    return {
      provider: "mock" as const,
      model: "local-mock",
    };
  }

  const provider = process.env.STORY_ANALYZER_PROVIDER?.trim().toLowerCase();
  const llmScope =
    process.env.STORY_ANALYZER_LLM_SCOPE?.trim().toLowerCase() ?? "chapter";

  if (provider === "openai" && (llmScope === "all" || llmScope === run.scope)) {
    return {
      provider: "openai" as const,
      model: process.env.OPENAI_MODEL ?? "gpt-5.6-luna",
    };
  }

  return {
    provider: "unknown" as const,
  };
}
