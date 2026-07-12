import { z } from "zod";

export const MAX_MANUSCRIPT_BODY_CHARS = 1_000_000;
export const MAX_MANUSCRIPT_HTML_CHARS = 2_000_000;
export const MAX_MANUSCRIPT_JSON_CHARS = 2_000_000;
export const MAX_MANUSCRIPT_MEMO_CHARS = 20_000;
export const MAX_EDITOR_SETTINGS_CHARS = 20_000;
export const MAX_MANUSCRIPT_SNAPSHOT_CHARS = 4_000_000;
export const MAX_ENTITY_ID_CHARS = 200;
export const MAX_RELATIONSHIP_MAP_JSON_CHARS = 8_000_000;

export const ProjectInputSchema = z.object({
  title: z.string().trim().min(1, "제목을 입력해 주세요.").max(120),
  description: z.string().trim().max(1000).default(""),
  genre: z.string().trim().max(80).default(""),
  targetAudience: z.string().trim().max(120).default(""),
});

export const ManuscriptInputSchema = z
  .object({
    projectId: z.string().min(1).max(MAX_ENTITY_ID_CHARS),
    chapterNumber: z.coerce.number().int().min(1).max(999),
    title: z.string().trim().min(1, "챕터 제목을 입력해 주세요.").max(160),
    body: z.string().max(MAX_MANUSCRIPT_BODY_CHARS).default(""),
    contentHtml: z.string().max(MAX_MANUSCRIPT_HTML_CHARS).optional().nullable(),
    contentJson: z.string().max(MAX_MANUSCRIPT_JSON_CHARS).optional().nullable(),
    editorSettings: z
      .string()
      .max(MAX_EDITOR_SETTINGS_CHARS)
      .optional()
      .nullable(),
    memo: z.string().max(MAX_MANUSCRIPT_MEMO_CHARS).default(""),
  })
  .superRefine((value, context) => {
    const totalLength =
      value.body.length +
      (value.contentHtml?.length ?? 0) +
      (value.contentJson?.length ?? 0) +
      (value.editorSettings?.length ?? 0) +
      value.memo.length;

    if (totalLength > MAX_MANUSCRIPT_SNAPSHOT_CHARS) {
      context.addIssue({
        code: "custom",
        message: "원고 저장 데이터가 허용 크기를 초과했습니다.",
        path: ["body"],
      });
    }
  });

export const CharacterConceptInputSchema = z.object({
  projectId: z.string().min(1).max(MAX_ENTITY_ID_CHARS),
  conceptId: z.preprocess(
    (value) => (value === "" ? null : value),
    z.string().min(1).max(MAX_ENTITY_ID_CHARS).optional().nullable(),
  ),
  name: z.string().trim().min(1, "인물 이름을 입력해 주세요.").max(80),
  role: z.string().trim().max(40).default("unknown"),
  status: z.string().trim().max(40).default("draft"),
  tags: z.string().trim().max(500).default(""),
  logline: z.string().trim().max(300).default(""),
  description: z.string().trim().max(1200).default(""),
  appearance: z.string().trim().max(1200).default(""),
  voice: z.string().trim().max(1200).default(""),
  goal: z.string().trim().max(1200).default(""),
  motivation: z.string().trim().max(1200).default(""),
  desire: z.string().trim().max(1200).default(""),
  fear: z.string().trim().max(1200).default(""),
  wound: z.string().trim().max(1200).default(""),
  secret: z.string().trim().max(1200).default(""),
  strength: z.string().trim().max(1200).default(""),
  weakness: z.string().trim().max(1200).default(""),
  conflict: z.string().trim().max(1200).default(""),
  relationshipNotes: z.string().trim().max(2000).default(""),
  backstory: z.string().trim().max(2000).default(""),
  arcStart: z.string().trim().max(1200).default(""),
  arcTurningPoint: z.string().trim().max(1200).default(""),
  arcEnd: z.string().trim().max(1200).default(""),
  plotFunction: z.string().trim().max(1200).default(""),
});

const RelationshipMapColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/u)
  .default("#9cc2bc");

export const RelationshipMapSchema = z.object({
  nodes: z
    .array(
      z.object({
        id: z.string().min(1).max(MAX_ENTITY_ID_CHARS),
        label: z.string().trim().min(1).max(80),
        role: z.string().trim().max(200).default(""),
        group: z.string().trim().max(60).default(""),
        color: RelationshipMapColorSchema,
        imageUrl: z
          .string()
          .max(300_000)
          .refine(
            (value) =>
              value === "" ||
              /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/iu.test(value),
            "인물 이미지는 PNG, JPEG 또는 WebP 데이터만 사용할 수 있습니다.",
          )
          .optional()
          .default(""),
        x: z.number().finite(),
        y: z.number().finite(),
      }),
    )
    .max(60)
    .default([]),
  edges: z
    .array(
      z.object({
        id: z.string().min(1).max(MAX_ENTITY_ID_CHARS),
        source: z.string().min(1).max(MAX_ENTITY_ID_CHARS),
        target: z.string().min(1).max(MAX_ENTITY_ID_CHARS),
        label: z.string().trim().max(60).default(""),
        type: z
          .enum(["family", "ally", "hostile", "romance", "neutral"])
          .default("neutral"),
      }),
    )
    .max(200)
    .default([]),
});

export type RelationshipMap = z.infer<typeof RelationshipMapSchema>;

export const EMPTY_RELATIONSHIP_MAP: RelationshipMap = { nodes: [], edges: [] };

export function parseRelationshipMapJson(value: string | null | undefined) {
  if (!value) {
    return EMPTY_RELATIONSHIP_MAP;
  }

  try {
    return RelationshipMapSchema.parse(JSON.parse(value));
  } catch {
    return EMPTY_RELATIONSHIP_MAP;
  }
}

export function formDataToObject(formData: FormData) {
  return Object.fromEntries(formData.entries());
}
