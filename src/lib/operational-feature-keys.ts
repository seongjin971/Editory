export const OPERATIONAL_FEATURES = {
  aiAnalysis: "ai_analysis",
  exportManuscript: "export_manuscript",
  relationshipGeneration: "relationship_generation",
  wordImport: "word_import",
} as const;

export type OperationalFeatureKey =
  (typeof OPERATIONAL_FEATURES)[keyof typeof OPERATIONAL_FEATURES];

export const OPERATIONAL_FEATURE_KEYS = Object.values(OPERATIONAL_FEATURES);

export function isOperationalFeatureKey(
  value: string,
): value is OperationalFeatureKey {
  return OPERATIONAL_FEATURE_KEYS.includes(value as OperationalFeatureKey);
}
