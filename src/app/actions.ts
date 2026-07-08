"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getStoryAnalyzer, shouldUseOpenAI } from "@/lib/analysis";
import {
  ANALYSIS_DAILY_QUOTA_EXCEEDED_MESSAGE,
  assertAnalysisDailyQuotaAvailable,
  isAnalysisDailyQuotaExceededError,
} from "@/lib/analysis/quota";
import { getCurrentSession, requireUser } from "@/lib/auth";
import {
  getLatestAnalysis,
  getManuscript,
  getManuscripts,
  getProject,
  saveAnalysisResult,
} from "@/lib/data";
import { roleLabels } from "@/lib/labels";
import { prisma } from "@/lib/prisma";
import { requireOwnedProject } from "@/lib/project-access";
import {
  CharacterConceptInputSchema,
  ManuscriptInputSchema,
  ProjectInputSchema,
  RelationshipMapSchema,
  formDataToObject,
  parseRelationshipMapJson,
} from "@/lib/validation";
import { parseWordDocument } from "@/lib/word-import";

const IdSchema = z.string().min(1);
const SaveWritingManuscriptSchema = ManuscriptInputSchema.extend({
  manuscriptId: z.string().min(1).optional().nullable(),
});
const LoadWritingManuscriptSchema = z.object({
  projectId: IdSchema,
  manuscriptId: IdSchema,
});
const GenerateRelationshipMapFromAnalysisSchema = z.object({
  projectId: IdSchema,
  overwrite: z.boolean().optional().default(false),
});
const ImportAnalyzedCharactersAsConceptsSchema = z.object({
  projectId: IdSchema,
});
const SaveRelationshipMapSchema = z.object({
  projectId: IdSchema,
  mapJson: z.string(),
});
const NO_ANALYSIS_ERROR = "분석 결과가 없습니다. 먼저 분석을 실행해 주세요.";
type WorkspaceAnalysisActionResult =
  | { error: string; ok: false }
  | { ok: true };
const roleColors: Record<string, string> = {
  protagonist: "#7fc9ca",
  antagonist: "#c0504d",
  ally: "#3f7f9d",
  mentor: "#8a6fb0",
  rival: "#c98a3d",
  love_interest: "#d9789a",
  side_character: "#9aa6a0",
  unknown: "#9aa6a0",
};

type AnalyzedCharacterConceptSource = {
  arcSummary: string;
  conflict: string;
  desire: string;
  firstAppearanceChapter: string;
  importanceScore: number;
  name: string;
  relationshipNotes: string;
  role: string;
  weakness: string;
};

export async function createProject(formData: FormData) {
  const user = await requireUser();
  const data = ProjectInputSchema.parse(formDataToObject(formData));
  const project = await prisma.project.create({
    data: {
      ...data,
      ownerId: user.sub,
    },
  });

  revalidatePath("/");
  revalidatePath("/dashboard");
  redirect(`/projects/${project.id}/write`);
}

export async function verifyWritingSession() {
  const session = await getCurrentSession();

  return { ok: Boolean(session) };
}

export async function updateProject(formData: FormData) {
  const projectId = IdSchema.parse(formData.get("projectId"));
  const data = ProjectInputSchema.parse(formDataToObject(formData));

  await requireOwnedProject(projectId);
  await prisma.project.update({
    where: { id: projectId },
    data,
  });

  revalidatePath("/");
  revalidatePath(`/projects/${projectId}`);
  redirect(`/projects/${projectId}/settings`);
}

export async function deleteProject(formData: FormData) {
  const projectId = IdSchema.parse(formData.get("projectId"));

  await requireOwnedProject(projectId);
  await prisma.project.delete({
    where: { id: projectId },
  });

  revalidatePath("/");
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function createManuscript(formData: FormData) {
  const data = ManuscriptInputSchema.parse(formDataToObject(formData));

  await requireOwnedProject(data.projectId);
  const manuscript = await prisma.manuscript.create({ data });

  revalidateWritingScope(data.projectId);
  redirect(`/projects/${data.projectId}/manuscripts/${manuscript.id}`);
}

export async function updateManuscript(formData: FormData) {
  const manuscriptId = IdSchema.parse(formData.get("manuscriptId"));
  const data = ManuscriptInputSchema.parse(formDataToObject(formData));

  await requireOwnedProject(data.projectId);
  await prisma.manuscript.findFirstOrThrow({
    where: {
      id: manuscriptId,
      projectId: data.projectId,
    },
  });
  await prisma.manuscript.update({
    where: { id: manuscriptId },
    data: {
      chapterNumber: data.chapterNumber,
      title: data.title,
      body: data.body,
      memo: data.memo,
    },
  });

  revalidateWritingScope(data.projectId);
  revalidatePath(`/projects/${data.projectId}/manuscripts/${manuscriptId}`);
  redirect(`/projects/${data.projectId}/manuscripts/${manuscriptId}`);
}

export async function deleteManuscript(formData: FormData) {
  const projectId = IdSchema.parse(formData.get("projectId"));
  const manuscriptId = IdSchema.parse(formData.get("manuscriptId"));

  await requireOwnedProject(projectId);
  await prisma.manuscript.findFirstOrThrow({
    where: {
      id: manuscriptId,
      projectId,
    },
  });
  await prisma.manuscript.delete({
    where: { id: manuscriptId },
  });

  revalidateWritingScope(projectId);
  redirect(`/projects/${projectId}/manuscripts`);
}

export async function analyzeProject(formData: FormData) {
  const projectId = IdSchema.parse(formData.get("projectId"));

  await requireOwnedProject(projectId);
  try {
    await runProjectAnalysis(projectId);
  } catch (error) {
    if (isAnalysisDailyQuotaExceededError(error)) {
      redirect(`/projects/${projectId}/analysis?analysisError=quota`);
    }

    throw error;
  }

  revalidateProject(projectId);
  redirect(`/projects/${projectId}/analysis`);
}

export async function analyzeChapter(formData: FormData) {
  const projectId = IdSchema.parse(formData.get("projectId"));
  const manuscriptId = IdSchema.parse(formData.get("manuscriptId"));

  await requireOwnedProject(projectId);
  try {
    await runChapterAnalysis(projectId, manuscriptId);
  } catch (error) {
    if (isAnalysisDailyQuotaExceededError(error)) {
      redirect(`/projects/${projectId}/analysis?analysisError=quota`);
    }

    throw error;
  }

  revalidateProject(projectId);
  redirect(`/projects/${projectId}/analysis`);
}

export async function createBlankManuscript(projectIdInput: string) {
  const projectId = IdSchema.parse(projectIdInput);

  await requireOwnedProject(projectId);
  const latest = await prisma.manuscript.findFirst({
    where: { projectId },
    orderBy: { chapterNumber: "desc" },
  });
  const chapterNumber = (latest?.chapterNumber ?? 0) + 1;
  const manuscript = await prisma.manuscript.create({
    data: {
      projectId,
      chapterNumber,
      title: `${chapterNumber}장 초안`,
      body: "",
      memo: "",
    },
  });

  revalidateWritingScope(projectId);

  return { manuscriptId: manuscript.id };
}

export async function importWordManuscript(formData: FormData) {
  const projectId = IdSchema.parse(formData.get("projectId"));
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return { error: "가져올 Word 문서를 선택해 주세요.", ok: false };
  }

  try {
    await requireOwnedProject(projectId);

    const imported = await parseWordDocument(file);
    const latest = await prisma.manuscript.findFirst({
      where: { projectId },
      orderBy: { chapterNumber: "desc" },
    });
    const chapterNumber = (latest?.chapterNumber ?? 0) + 1;
    const manuscript = await prisma.manuscript.create({
      data: {
        projectId,
        chapterNumber,
        title: imported.fileBaseName,
        body: imported.plainText,
        contentHtml: imported.contentHtml,
        contentJson: null,
        memo: `Word 문서에서 가져옴: ${file.name}`,
      },
    });

    revalidateWritingScope(projectId);

    return { manuscriptId: manuscript.id, ok: true };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Word 문서를 가져오는 중 오류가 발생했습니다.",
      ok: false,
    };
  }
}

export async function saveWritingManuscript(input: unknown) {
  const data = SaveWritingManuscriptSchema.parse(input);
  const manuscriptId = data.manuscriptId ?? null;

  await requireOwnedProject(data.projectId);
  if (manuscriptId) {
    await prisma.manuscript.findFirstOrThrow({
      where: {
        id: manuscriptId,
        projectId: data.projectId,
      },
    });
  }

  const manuscript = manuscriptId
    ? await prisma.manuscript.update({
        where: { id: manuscriptId },
        data: {
          chapterNumber: data.chapterNumber,
          title: data.title,
          body: data.body,
          contentHtml: data.contentHtml ?? null,
          contentJson: data.contentJson ?? null,
          editorSettings: data.editorSettings ?? null,
          memo: data.memo,
        },
      })
    : await prisma.manuscript.create({
        data: {
          projectId: data.projectId,
          chapterNumber: data.chapterNumber,
          title: data.title,
          body: data.body,
          contentHtml: data.contentHtml ?? null,
          contentJson: data.contentJson ?? null,
          editorSettings: data.editorSettings ?? null,
          memo: data.memo,
        },
      });

  revalidateWritingScope(data.projectId);

  return {
    manuscriptId: manuscript.id,
    updatedAt: manuscript.updatedAt.toISOString(),
  };
}

export async function loadWritingManuscript(input: unknown) {
  const data = LoadWritingManuscriptSchema.parse(input);

  await requireUser();
  const manuscript = await getManuscript(data.projectId, data.manuscriptId);

  if (!manuscript) {
    return null;
  }

  return {
    id: manuscript.id,
    chapterNumber: manuscript.chapterNumber,
    title: manuscript.title,
    body: manuscript.body,
    contentHtml: manuscript.contentHtml,
    contentJson: manuscript.contentJson,
    editorSettings: manuscript.editorSettings,
    memo: manuscript.memo,
    updatedAt: manuscript.updatedAt.toISOString(),
  };
}

export async function deleteWritingManuscript(input: {
  projectId: string;
  manuscriptId: string;
}) {
  const projectId = IdSchema.parse(input.projectId);
  const manuscriptId = IdSchema.parse(input.manuscriptId);

  await requireOwnedProject(projectId);
  await prisma.manuscript.deleteMany({
    where: {
      id: manuscriptId,
      projectId,
    },
  });

  const next = await prisma.manuscript.findFirst({
    where: { projectId },
    orderBy: { chapterNumber: "asc" },
  });

  revalidateWritingScope(projectId);

  return { nextManuscriptId: next?.id ?? null };
}

export async function analyzeProjectFromWorkspace(
  projectIdInput: string,
): Promise<WorkspaceAnalysisActionResult> {
  const projectId = IdSchema.parse(projectIdInput);

  await requireOwnedProject(projectId);
  try {
    await runProjectAnalysis(projectId);
  } catch (error) {
    if (isAnalysisDailyQuotaExceededError(error)) {
      return { error: ANALYSIS_DAILY_QUOTA_EXCEEDED_MESSAGE, ok: false };
    }

    throw error;
  }
  revalidateProject(projectId);

  return { ok: true };
}

export async function analyzeChapterFromWorkspace(input: {
  projectId: string;
  manuscriptId: string;
}): Promise<WorkspaceAnalysisActionResult> {
  const projectId = IdSchema.parse(input.projectId);
  const manuscriptId = IdSchema.parse(input.manuscriptId);

  await requireOwnedProject(projectId);
  try {
    await runChapterAnalysis(projectId, manuscriptId);
  } catch (error) {
    if (isAnalysisDailyQuotaExceededError(error)) {
      return { error: ANALYSIS_DAILY_QUOTA_EXCEEDED_MESSAGE, ok: false };
    }

    throw error;
  }
  revalidateProject(projectId);

  return { ok: true };
}

export async function createCharacterConcept(projectIdInput: string) {
  const projectId = IdSchema.parse(projectIdInput);

  await requireOwnedProject(projectId);
  const count = await prisma.characterConcept.count({ where: { projectId } });
  const concept = await prisma.characterConcept.create({
    data: {
      projectId,
      name: count === 0 ? "새 인물" : `새 인물 ${count + 1}`,
      role: "unknown",
      status: "draft",
      tagsJson: JSON.stringify(["초안"]),
      logline: "이 인물이 이야기에서 맡는 한 줄 기능을 적어보세요.",
    },
  });

  revalidateProject(projectId);
  return { conceptId: concept.id };
}

export async function saveCharacterConcept(formData: FormData) {
  const data = CharacterConceptInputSchema.parse(formDataToObject(formData));
  const tagsJson = JSON.stringify(parseHashTags(data.tags));
  const payload = {
    name: data.name,
    role: data.role,
    status: data.status,
    tagsJson,
    logline: data.logline,
    description: data.description,
    appearance: data.appearance,
    voice: data.voice,
    goal: data.goal,
    motivation: data.motivation,
    desire: data.desire,
    fear: data.fear,
    wound: data.wound,
    secret: data.secret,
    strength: data.strength,
    weakness: data.weakness,
    conflict: data.conflict,
    relationshipNotes: data.relationshipNotes,
    backstory: data.backstory,
    arcStart: data.arcStart,
    arcTurningPoint: data.arcTurningPoint,
    arcEnd: data.arcEnd,
    plotFunction: data.plotFunction,
  };

  await requireOwnedProject(data.projectId);
  if (data.conceptId) {
    await prisma.characterConcept.updateMany({
      where: {
        id: data.conceptId,
        projectId: data.projectId,
      },
      data: payload,
    });
  } else {
    await prisma.characterConcept.create({
      data: {
        ...payload,
        projectId: data.projectId,
      },
    });
  }

  revalidateProject(data.projectId);
}

function parseHashTags(value: string) {
  const hashTags = Array.from(value.matchAll(/#([^#\s,]+)/g), (match) =>
    match[1].trim(),
  ).filter(Boolean);
  const tags =
    hashTags.length > 0
      ? hashTags
      : value
          .split(/[,\s]+/)
          .map((tag) => tag.replace(/^#/, "").trim())
          .filter(Boolean);

  return Array.from(new Set(tags));
}

export async function deleteCharacterConcept(input: {
  conceptId: string;
  projectId: string;
}) {
  const projectId = IdSchema.parse(input.projectId);
  const conceptId = IdSchema.parse(input.conceptId);

  await requireOwnedProject(projectId);
  await prisma.characterConcept.deleteMany({
    where: {
      id: conceptId,
      projectId,
    },
  });

  revalidateProject(projectId);
  return { ok: true };
}

export async function importAnalyzedCharacterAsConcept(input: {
  characterId: string;
  projectId: string;
}) {
  const projectId = IdSchema.parse(input.projectId);
  const characterId = IdSchema.parse(input.characterId);

  await requireOwnedProject(projectId);
  const character = await prisma.characterProfile.findFirstOrThrow({
    where: {
      id: characterId,
      projectId,
    },
  });

  const concept = await prisma.characterConcept.create({
    data: createAnalyzedCharacterConceptData(projectId, character),
  });

  revalidateProject(projectId);
  return { conceptId: concept.id };
}

export async function importAnalyzedCharactersAsConcepts(input: {
  projectId: string;
}) {
  const data = ImportAnalyzedCharactersAsConceptsSchema.parse(input);

  await requireUser();
  const analysis = await getLatestAnalysis(data.projectId);

  if (!analysis) {
    return { error: NO_ANALYSIS_ERROR };
  }

  const existingConcepts = await prisma.characterConcept.findMany({
    where: { projectId: data.projectId },
    select: { name: true },
  });
  const seenNames = new Set(
    existingConcepts.map((concept) => normalizeConceptName(concept.name)),
  );
  const conceptsToCreate: ReturnType<typeof createAnalyzedCharacterConceptData>[] =
    [];
  let skipped = 0;

  for (const character of analysis.characters) {
    const name = character.name.trim();
    const normalizedName = normalizeConceptName(name);

    if (!name || seenNames.has(normalizedName)) {
      skipped += 1;
      continue;
    }

    seenNames.add(normalizedName);
    conceptsToCreate.push(
      createAnalyzedCharacterConceptData(data.projectId, {
        ...character,
        name,
      }),
    );
  }

  if (conceptsToCreate.length > 0) {
    await prisma.characterConcept.createMany({ data: conceptsToCreate });
  }

  revalidateProject(data.projectId);
  return { ok: true, created: conceptsToCreate.length, skipped };
}

export async function generateRelationshipMapFromAnalysis(input: {
  overwrite?: boolean;
  projectId: string;
}) {
  const data = GenerateRelationshipMapFromAnalysisSchema.parse(input);

  await requireUser();
  const analysis = await getLatestAnalysis(data.projectId);

  if (!analysis) {
    return { error: NO_ANALYSIS_ERROR };
  }

  const project = await prisma.project.findUnique({
    where: { id: data.projectId },
    select: { relationshipMapJson: true },
  });
  const existingMap = parseRelationshipMapJson(project?.relationshipMapJson);

  if (existingMap.nodes.length > 0 && !data.overwrite) {
    return { needsConfirm: true };
  }

  const characters = [...analysis.characters]
    .map((character) => ({ ...character, name: character.name.trim().slice(0, 80) }))
    .filter((character) => character.name.length > 0)
    .sort((left, right) => right.importanceScore - left.importanceScore)
    .slice(0, 60);

  if (characters.length === 0) {
    return { error: "분석 결과에서 사용할 인물 이름을 찾지 못했습니다." };
  }

  const nodes = characters.map((character, index) => {
    const total = Math.max(characters.length, 1);
    const angle = (index / total) * Math.PI * 2;

    return {
      id: crypto.randomUUID(),
      label: character.name,
      role: roleLabels[character.role] ?? character.role,
      group: "",
      color: roleColors[character.role] ?? roleColors.unknown,
      imageUrl: "",
      x: 480 + Math.cos(angle) * 220,
      y: 300 + Math.sin(angle) * 220,
    };
  });
  const nodeIdByName = new Map<string, string>();

  for (const node of nodes) {
    const normalizedName = normalizeCharacterName(node.label);

    if (!nodeIdByName.has(normalizedName)) {
      nodeIdByName.set(normalizedName, node.id);
    }
  }

  const edgeKeys = new Set<string>();
  const edges: z.infer<typeof RelationshipMapSchema>["edges"] = [];
  const addEdge = (
    sourceId: string,
    targetId: string,
    type: z.infer<typeof RelationshipMapSchema>["edges"][number]["type"],
    label: string,
  ) => {
    if (sourceId === targetId || edges.length >= 200) {
      return;
    }

    const [source, target] = [sourceId, targetId].sort();
    const key = `${source}:${target}`;

    if (edgeKeys.has(key)) {
      return;
    }

    edgeKeys.add(key);
    edges.push({
      id: crypto.randomUUID(),
      source,
      target,
      type,
      label: label.slice(0, 60),
    });
  };

  if (analysis.relationships.length > 0) {
    for (const relationship of analysis.relationships) {
      const sourceId = nodeIdByName.get(normalizeCharacterName(relationship.source));
      const targetId = nodeIdByName.get(normalizeCharacterName(relationship.target));

      if (!sourceId || !targetId) {
        continue;
      }

      addEdge(sourceId, targetId, relationship.type, relationship.label);

      if (edges.length >= 200) {
        break;
      }
    }
  } else {
    timelineEventsLoop: for (const event of analysis.timelineEvents) {
      const eventNodeIds = Array.from(
        new Set(
          event.characters
            .map((name) => nodeIdByName.get(normalizeCharacterName(name)))
            .filter((id): id is string => Boolean(id)),
        ),
      );

      for (let i = 0; i < eventNodeIds.length; i += 1) {
        for (let j = i + 1; j < eventNodeIds.length; j += 1) {
          addEdge(eventNodeIds[i], eventNodeIds[j], "neutral", "");

          if (edges.length >= 200) {
            break timelineEventsLoop;
          }
        }
      }
    }
  }

  const map = RelationshipMapSchema.parse({ nodes, edges });

  await prisma.project.update({
    where: { id: data.projectId },
    data: { relationshipMapJson: JSON.stringify(map) },
  });

  revalidatePath(`/projects/${data.projectId}/relationships`);
  return { ok: true, nodeCount: map.nodes.length, edgeCount: map.edges.length };
}

export async function saveRelationshipMap(input: {
  mapJson: string;
  projectId: string;
}) {
  const data = SaveRelationshipMapSchema.parse(input);
  let parsed: z.infer<typeof RelationshipMapSchema>;

  try {
    parsed = RelationshipMapSchema.parse(JSON.parse(data.mapJson));
  } catch {
    return {
      error: "인물 관계도 데이터 형식이 올바르지 않습니다.",
      ok: false,
    };
  }

  await requireOwnedProject(data.projectId);
  await prisma.project.update({
    where: { id: data.projectId },
    data: { relationshipMapJson: JSON.stringify(parsed) },
  });

  revalidatePath(`/projects/${data.projectId}/relationships`);
  return { ok: true };
}

function createAnalyzedCharacterConceptData(
  projectId: string,
  character: AnalyzedCharacterConceptSource,
) {
  return {
    projectId,
    name: character.name,
    role: character.role,
    status: "analysis_draft",
    tagsJson: JSON.stringify(["분석 기반", character.firstAppearanceChapter]),
    logline: character.arcSummary,
    desire: character.desire,
    weakness: character.weakness,
    conflict: character.conflict,
    relationshipNotes: character.relationshipNotes,
    arcStart: "원고 분석 기반 초안",
    arcEnd: character.arcSummary,
    plotFunction: `${character.firstAppearanceChapter}에서 처음 포착된 ${character.importanceScore}점 비중의 인물입니다.`,
  };
}

function normalizeCharacterName(name: string) {
  return name.normalize("NFKC").trim().toLocaleLowerCase("ko").replace(/\s+/g, "");
}

function normalizeConceptName(name: string) {
  return name.normalize("NFKC").trim();
}

async function runProjectAnalysis(projectId: string) {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
  });
  await assertAnalysisDailyQuotaAvailable({
    ownerId: project.ownerId,
    scope: "project",
  });
  const manuscripts = await prisma.manuscript.findMany({
    where: { projectId },
    orderBy: { chapterNumber: "asc" },
  });
  const analyzer = getStoryAnalyzer("project");

  try {
    const analysis = await analyzer.analyze({ project, manuscripts });
    await saveAnalysisResult({
      projectId,
      scope: "project",
      analysis,
    });
  } catch (error) {
    await recordFailedAnalysis(projectId, null, "project", error);
    throw error;
  }
}

async function runChapterAnalysis(projectId: string, manuscriptId: string) {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
  });
  await assertAnalysisDailyQuotaAvailable({
    ownerId: project.ownerId,
    scope: "chapter",
  });
  const manuscript = await prisma.manuscript.findFirstOrThrow({
    where: {
      id: manuscriptId,
      projectId,
    },
  });
  const analyzer = getStoryAnalyzer("chapter");

  try {
    const analysis = await analyzer.analyze({
      project,
      manuscripts: [manuscript],
    });
    await saveAnalysisResult({
      projectId,
      manuscriptId,
      scope: "chapter",
      analysis,
    });
  } catch (error) {
    await recordFailedAnalysis(projectId, manuscriptId, "chapter", error);
    throw error;
  }
}

async function recordFailedAnalysis(
  projectId: string,
  manuscriptId: string | null,
  scope: "project" | "chapter",
  error: unknown,
) {
  await prisma.analysisRun.create({
    data: {
      projectId,
      manuscriptId,
      provider: shouldUseOpenAI(scope) ? "openai" : "mock",
      scope,
      status: "failed",
      summary: "분석 중 오류가 발생했습니다.",
      rawJson: JSON.stringify({
        message: error instanceof Error ? error.message : "Unknown error",
      }),
    },
  });
}

function revalidateProject(projectId: string) {
  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/write`);
  revalidatePath(`/projects/${projectId}/analysis`);
  revalidatePath(`/projects/${projectId}/characters`);
  revalidatePath(`/projects/${projectId}/relationships`);
}

function revalidateWritingScope(projectId: string) {
  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/write`);
  revalidatePath(`/projects/${projectId}/manuscripts`);
}

function sanitizeExportFilename(name: string) {
  return name.replace(/[\\/:*?"<>|\n\r]+/g, "_").trim().slice(0, 80) || "manuscript";
}

export async function exportManuscriptText(input: {
  projectId: string;
  manuscriptId?: string | null;
}) {
  const projectId = IdSchema.parse(input.projectId);
  const manuscriptId = input.manuscriptId ? IdSchema.parse(input.manuscriptId) : null;

  if (manuscriptId) {
    const manuscript = await getManuscript(projectId, manuscriptId);

    if (!manuscript) {
      return null;
    }

    return {
      filename: `${manuscript.chapterNumber}_${sanitizeExportFilename(manuscript.title)}.txt`,
      content: `${manuscript.chapterNumber}. ${manuscript.title}\n\n${manuscript.body}`,
    };
  }

  const [project, manuscripts] = await Promise.all([
    getProject(projectId),
    getManuscripts(projectId),
  ]);
  const content = manuscripts
    .map(
      (manuscript) =>
        `${manuscript.chapterNumber}. ${manuscript.title}\n\n${manuscript.body}`,
    )
    .join("\n\n\n");

  return {
    filename: `${sanitizeExportFilename(project?.title ?? "원고")}.txt`,
    content,
  };
}

const SearchManuscriptsSchema = z.object({
  projectId: IdSchema,
  query: z.string().trim().min(1).max(100),
});

export async function searchManuscripts(input: {
  projectId: string;
  query: string;
}) {
  const parsed = SearchManuscriptsSchema.safeParse(input);

  if (!parsed.success) {
    return [];
  }

  const { projectId, query } = parsed.data;
  const manuscripts = await getManuscripts(projectId);
  const needle = query.toLowerCase();
  const results: Array<{
    chapterNumber: number;
    manuscriptId: string;
    occurrences: number;
    snippet: string;
    title: string;
  }> = [];

  for (const manuscript of manuscripts) {
    const haystack = `${manuscript.title}\n${manuscript.body}`;
    const lower = haystack.toLowerCase();
    const firstIndex = lower.indexOf(needle);

    if (firstIndex === -1) {
      continue;
    }

    let occurrences = 0;
    let from = 0;

    while (true) {
      const hit = lower.indexOf(needle, from);

      if (hit === -1) {
        break;
      }

      occurrences += 1;
      from = hit + needle.length;
    }

    const start = Math.max(0, firstIndex - 30);
    const end = Math.min(haystack.length, firstIndex + needle.length + 30);
    const snippet = `${start > 0 ? "…" : ""}${haystack
      .slice(start, end)
      .replace(/\s+/g, " ")
      .trim()}${end < haystack.length ? "…" : ""}`;

    results.push({
      chapterNumber: manuscript.chapterNumber,
      manuscriptId: manuscript.id,
      occurrences,
      snippet,
      title: manuscript.title,
    });
  }

  return results;
}
