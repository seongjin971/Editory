// MVP 집중 모드. true면 부수 기능을 UI에서 숨긴다. 끄면 전부 복구.
export const FOCUS_MVP =
  process.env.NEXT_PUBLIC_FOCUS_MVP !== "false";

// 관계도 편집기 PC 레이아웃. false면 기존 보조창/편집 패널 배치로 복구.
export const RELATIONSHIP_EDITOR_V2 =
  process.env.NEXT_PUBLIC_RELATIONSHIP_EDITOR_V2 !== "false";
