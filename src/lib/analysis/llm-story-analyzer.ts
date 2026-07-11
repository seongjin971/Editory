import type { Manuscript, Project } from "@prisma/client";
import { StoryAnalysisSchema, type StoryAnalysis } from "./schema";
import type { StoryAnalyzer } from "./story-analyzer";

export const STORY_ANALYSIS_PROMPT_TEMPLATE = `
You are Editory's story structure analysis engine. Return only JSON that satisfies StoryAnalysisSchema.

Analyze the project and manuscripts for:
- storyline beats
- chronological timeline
- event extraction and proportions
- character concepts and arcs
- explicit relationships between character pairs
- cliché and overused-trope detection
- resemblance to mass-market genre patterns (describe trope categories only, never real titles)
- plot-to-manuscript mapping
- consistency issues
- pacing and tension diagnosis

Use Korean for all reader-facing analysis fields.
Use only the provided manuscript text. Do not invent copyrighted worlds, famous characters, or unsupported facts.
Keep recommendations practical for a fiction writer. Preserve the author's voice; analyze structure instead of rewriting the manuscript.
If the manuscript is short, produce fewer high-confidence items instead of padding the result.
인물 쌍의 명시적 관계를 relationships로 추출. source/target은 characters의 이름과 일치시키고, type은 가족=family, 우호/조력=ally, 적대/대립=hostile, 연인/부부=romance, 그 외=neutral, label은 한국어 관계 표현(모자/부녀/부부/연인/대립/조력 등). 불확실하면 비우지 말고 생략.
`;

const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const DEFAULT_MODEL = "gpt-5.6-luna";
const DEFAULT_MAX_INPUT_CHARS = 18_000;
const DEFAULT_MAX_OUTPUT_TOKENS = 16_000;
const DEFAULT_REASONING_EFFORT = "low";
const TRUNCATED_OUTPUT_ERROR_MESSAGE =
  "분석 출력이 토큰 한도에서 잘렸습니다. 챕터를 더 짧게 나누거나 OPENAI_MAX_OUTPUT_TOKENS 를 높여 주세요.";

type LlmStoryAnalyzerOptions = {
  apiKey?: string;
  fallback?: StoryAnalyzer;
  maxInputChars?: number;
  model?: string;
  reasoningEffort?: OpenAiReasoningEffort;
};

type OpenAiReasoningEffort =
  | "none"
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max";

type OpenAiResponseContent = {
  refusal?: string;
  text?: string;
  type?: string;
};

type OpenAiResponseOutput = {
  content?: OpenAiResponseContent[];
  type?: string;
};

type OpenAiResponseJson = {
  error?: {
    message?: string;
  };
  incomplete_details?: {
    reason?: string;
  };
  output?: OpenAiResponseOutput[];
  output_text?: string;
  status?: string;
};

const stringSchema = { type: "string" } as const;
const stringArraySchema = {
  type: "array",
  items: stringSchema,
} as const;

const storyAnalysisJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "summary",
    "storyline",
    "timeline",
    "characters",
    "relationships",
    "cliches",
    "similarWorks",
    "eventWeights",
    "consistencyIssues",
    "recommendations",
  ],
  properties: {
    summary: stringSchema,
    storyline: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "beatOrder",
          "title",
          "summary",
          "involvedCharacters",
          "conflict",
          "outcome",
          "sourceChapterTitle",
        ],
        properties: {
          beatOrder: { type: "integer", minimum: 1 },
          title: stringSchema,
          summary: stringSchema,
          involvedCharacters: stringArraySchema,
          conflict: stringSchema,
          outcome: stringSchema,
          sourceChapterTitle: stringSchema,
        },
      },
    },
    timeline: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "chronologicalOrder",
          "narrativeOrder",
          "estimatedTimeLabel",
          "title",
          "description",
          "characters",
          "location",
          "cause",
          "effect",
          "confidence",
        ],
        properties: {
          chronologicalOrder: { type: "integer", minimum: 1 },
          narrativeOrder: { type: "integer", minimum: 1 },
          estimatedTimeLabel: stringSchema,
          title: stringSchema,
          description: stringSchema,
          characters: stringArraySchema,
          location: stringSchema,
          cause: stringSchema,
          effect: stringSchema,
          confidence: { type: "number", minimum: 0, maximum: 1 },
        },
      },
    },
    characters: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "name",
          "role",
          "desire",
          "weakness",
          "conflict",
          "relationshipNotes",
          "arcSummary",
          "firstAppearanceChapter",
          "importanceScore",
        ],
        properties: {
          name: stringSchema,
          role: {
            type: "string",
            enum: [
              "protagonist",
              "antagonist",
              "ally",
              "mentor",
              "rival",
              "love_interest",
              "side_character",
              "unknown",
            ],
          },
          desire: stringSchema,
          weakness: stringSchema,
          conflict: stringSchema,
          relationshipNotes: stringSchema,
          arcSummary: stringSchema,
          firstAppearanceChapter: stringSchema,
          importanceScore: { type: "integer", minimum: 0, maximum: 100 },
        },
      },
    },
    relationships: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["source", "target", "type", "label"],
        properties: {
          source: stringSchema,
          target: stringSchema,
          type: {
            type: "string",
            enum: ["family", "ally", "hostile", "romance", "neutral"],
          },
          label: { type: "string", maxLength: 60 },
        },
      },
    },
    cliches: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["trope", "severity", "description", "suggestion"],
        properties: {
          trope: { type: "string", maxLength: 60 },
          severity: { type: "string", enum: ["low", "medium", "high"] },
          description: { type: "string", maxLength: 200 },
          suggestion: { type: "string", maxLength: 200 },
        },
      },
    },
    similarWorks: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["pattern", "similarity", "sharedElements", "differentiation"],
        properties: {
          pattern: { type: "string", maxLength: 60 },
          similarity: { type: "string", enum: ["low", "medium", "high"] },
          sharedElements: { type: "string", maxLength: 200 },
          differentiation: { type: "string", maxLength: 200 },
        },
      },
    },
    eventWeights: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "category",
          "characterCount",
          "percentage",
          "diagnosis",
          "recommendation",
        ],
        properties: {
          category: {
            type: "string",
            enum: [
              "도입",
              "일상/설정",
              "발단",
              "갈등",
              "추적/탐색",
              "감정선",
              "반전",
              "클라이맥스",
              "결말/후킹",
            ],
          },
          characterCount: { type: "integer", minimum: 0 },
          percentage: { type: "number", minimum: 0, maximum: 100 },
          diagnosis: {
            type: "string",
            enum: ["부족", "적정", "과다"],
          },
          recommendation: stringSchema,
        },
      },
    },
    consistencyIssues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "severity",
          "type",
          "description",
          "relatedChapter",
          "suggestion",
        ],
        properties: {
          severity: {
            type: "string",
            enum: ["low", "medium", "high"],
          },
          type: {
            type: "string",
            enum: [
              "timeline_contradiction",
              "motivation_inconsistency",
              "unresolved_event",
              "repeated_information",
              "missing_causal_link",
              "sudden_relationship_change",
              "other",
            ],
          },
          description: stringSchema,
          relatedChapter: stringSchema,
          suggestion: stringSchema,
        },
      },
    },
    recommendations: stringArraySchema,
  },
} as const;

export class LlmStoryAnalyzer implements StoryAnalyzer {
  private readonly apiKey: string | undefined;

  private readonly fallback: StoryAnalyzer | undefined;

  private readonly maxInputChars: number;

  private readonly maxOutputTokens: number;

  private readonly model: string;

  private readonly reasoningEffort: OpenAiReasoningEffort;

  constructor(options: LlmStoryAnalyzerOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
    this.fallback = options.fallback;
    this.model = options.model ?? process.env.OPENAI_MODEL ?? DEFAULT_MODEL;
    this.reasoningEffort =
      options.reasoningEffort ??
      readReasoningEffort(process.env.OPENAI_REASONING_EFFORT);
    this.maxInputChars =
      options.maxInputChars ??
      readPositiveInteger(
        process.env.OPENAI_ANALYSIS_MAX_CHARS,
        DEFAULT_MAX_INPUT_CHARS,
      );
    this.maxOutputTokens = readPositiveInteger(
      process.env.OPENAI_MAX_OUTPUT_TOKENS,
      DEFAULT_MAX_OUTPUT_TOKENS,
    );
  }

  async analyze(input: {
    project: Project;
    manuscripts: Manuscript[];
  }): Promise<StoryAnalysis> {
    if (!this.apiKey) {
      return this.fallbackOrThrow(input, new Error("OPENAI_API_KEY is not set."));
    }

    try {
      return await this.analyzeWithOpenAI(input);
    } catch (error) {
      return this.fallbackOrThrow(input, error);
    }
  }

  private async analyzeWithOpenAI(input: {
    project: Project;
    manuscripts: Manuscript[];
  }) {
    const response = await fetch(OPENAI_RESPONSES_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.model,
        instructions: STORY_ANALYSIS_PROMPT_TEMPLATE,
        input: buildUserPrompt(input, this.maxInputChars),
        max_output_tokens: this.maxOutputTokens,
        reasoning: {
          effort: this.reasoningEffort,
        },
        text: {
          format: {
            type: "json_schema",
            name: "story_analysis",
            strict: true,
            schema: storyAnalysisJsonSchema,
          },
        },
      }),
    });

    const payload = (await response
      .json()
      .catch(() => ({}))) as OpenAiResponseJson;

    if (!response.ok) {
      throw new Error(
        payload.error?.message ??
          `OpenAI Responses API request failed with status ${response.status}.`,
      );
    }

    if (isTruncatedByOutputLimit(payload)) {
      throw new Error(TRUNCATED_OUTPUT_ERROR_MESSAGE);
    }

    const outputText = extractResponseText(payload);
    const parsed = parseJsonText(outputText);
    const analysis = StoryAnalysisSchema.parse(parsed);
    return {
      ...analysis,
      metadata: {
        provider: "openai" as const,
        model: this.model,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  private async fallbackOrThrow(
    input: {
      project: Project;
      manuscripts: Manuscript[];
    },
    error: unknown,
  ) {
    if (!this.fallback) {
      throw error;
    }

    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[LlmStoryAnalyzer] Falling back to mock analyzer: ${message}`);
    return this.fallback.analyze(input);
  }
}

function buildUserPrompt(
  input: {
    project: Project;
    manuscripts: Manuscript[];
  },
  maxInputChars: number,
) {
  const manuscripts = [...input.manuscripts].sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );
  let remainingChars = maxInputChars;
  const manuscriptBlocks: string[] = [];

  for (const manuscript of manuscripts) {
    if (remainingChars <= 0) {
      break;
    }

    const body = manuscript.body.trim();
    const clippedBody = truncateText(body, remainingChars);
    remainingChars -= clippedBody.length;

    manuscriptBlocks.push([
      `Chapter ${manuscript.chapterNumber}: ${manuscript.title}`,
      manuscript.memo ? `Memo: ${manuscript.memo}` : "Memo: ",
      "Plain text manuscript:",
      clippedBody || "(empty)",
    ].join("\n"));
  }

  return [
    "Analyze this Editory fiction project and return JSON only.",
    "",
    "Project metadata:",
    `Title: ${input.project.title}`,
    `Description: ${input.project.description || ""}`,
    `Genre: ${input.project.genre || ""}`,
    `Target audience: ${input.project.targetAudience || ""}`,
    "",
    "Manuscripts:",
    manuscriptBlocks.join("\n\n---\n\n") || "(no manuscript text)",
    "",
    "Output rules:",
    "- All prose fields must be Korean.",
    "- Use the exact event weight categories defined in the schema.",
    "- Use the exact diagnosis values 부족, 적정, 과다.",
    "- If there is no clear consistency issue, return an empty consistencyIssues array.",
    "- Make confidence a number between 0 and 1.",
    "- 인물 쌍의 명시적 관계를 relationships로 추출. source/target은 characters의 이름과 일치시키고, type은 가족=family, 우호/조력=ally, 적대/대립=hostile, 연인/부부=romance, 그 외=neutral, label은 한국어 관계 표현(모자/부녀/부부/연인/대립/조력 등). 불확실하면 비우지 말고 생략.",
    "- cliches: 진부한 표현·전개(클리셰)를 찾아 trope(전형 이름), severity(low/medium/high), description(어디서 어떻게 나타나는지), suggestion(비트는 방법)으로 정리. 없으면 빈 배열.",
    "- similarWorks: 작품이 떠올리게 하는 양산형 장르 전형을 pattern(예: 회귀 복수극, 악역 영애물), similarity(low/medium/high), sharedElements(겹치는 요소), differentiation(차별화 제안)으로 정리. 특정 실제 작품명·인물명은 절대 쓰지 말 것. 불확실하면 생략.",
  ].join("\n");
}

function truncateText(text: string, maxChars: number) {
  if (text.length <= maxChars) {
    return text;
  }

  return `${text.slice(0, Math.max(0, maxChars - 80))}\n\n[입력 길이 제한으로 이후 원고 일부가 생략되었습니다.]`;
}

function extractResponseText(payload: OpenAiResponseJson) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text;
  }

  const refusals: string[] = [];
  const chunks: string[] = [];

  for (const outputItem of payload.output ?? []) {
    for (const contentItem of outputItem.content ?? []) {
      if (typeof contentItem.refusal === "string") {
        refusals.push(contentItem.refusal);
      }

      if (typeof contentItem.text === "string") {
        chunks.push(contentItem.text);
      }
    }
  }

  if (refusals.length > 0) {
    throw new Error(`OpenAI refused the request: ${refusals.join(" ")}`);
  }

  const text = chunks.join("\n").trim();
  if (!text) {
    throw new Error("OpenAI response did not include text output.");
  }

  return text;
}

function isTruncatedByOutputLimit(payload: OpenAiResponseJson) {
  if (payload.status === "incomplete") {
    return true;
  }

  const reason = payload.incomplete_details?.reason?.toLowerCase() ?? "";
  return reason.includes("max") && reason.includes("token");
}

function parseJsonText(text: string) {
  const trimmed = text.trim();
  const fencedJson = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fencedJson?.[1] ?? trimmed);
}

function readPositiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function readReasoningEffort(
  value: string | undefined,
): OpenAiReasoningEffort {
  const normalized = value?.trim().toLowerCase();

  if (
    normalized === "none" ||
    normalized === "low" ||
    normalized === "medium" ||
    normalized === "high" ||
    normalized === "xhigh" ||
    normalized === "max"
  ) {
    return normalized;
  }

  return DEFAULT_REASONING_EFFORT;
}
