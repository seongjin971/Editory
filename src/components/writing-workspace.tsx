"use client";

import type { JSONContent } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  FileUp,
  Focus,
  LoaderCircle,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  PanelTopOpen,
  Pin,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type {
  ChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { clsx } from "clsx";
import {
  analyzeChapterFromWorkspace,
  analyzeProjectFromWorkspace,
  createBlankManuscript,
  deleteWritingManuscriptVersion,
  importWordManuscript,
  listWritingManuscriptVersions,
  loadWritingManuscript,
  restoreWritingManuscriptVersion,
  saveWritingManuscript,
} from "@/app/actions";
import { EditorSettingsPanel } from "@/components/editor/editor-settings-panel";
import { EditorToolbar } from "@/components/editor/editor-toolbar";
import { FocusModeShell } from "@/components/editor/focus-mode-shell";
import {
  RichManuscriptEditor,
  type RichEditorSnapshot,
} from "@/components/editor/rich-manuscript-editor";
import { SaveStatusBadge } from "@/components/editor/save-status-badge";
import type { StoryInsightData } from "@/components/editor/story-insight-panel";
import { WritingAssistantPanel } from "@/components/editor/writing-assistant-panel";
import { WritingStatsBar } from "@/components/editor/writing-stats-bar";
import { TextToSpeechControls } from "@/components/voice/TextToSpeechControls";
import { VoiceDraftPanel } from "@/components/voice/VoiceDraftPanel";
import { VoiceMicProvider } from "@/components/voice/voice-mic-context";
import { SIDEBAR_COLLAPSE_EVENT } from "@/components/project-shell";
import { withBasePath } from "@/lib/base-path";
import {
  parseEditorSettings,
  type EditorSettings,
} from "@/lib/editor-settings";
import { FOCUS_MVP, WRITE_REDESIGN } from "@/lib/feature-flags";
import { countCharacters, formatNumber } from "@/lib/format";
import {
  readDraftRecoveryRecord,
  removeDraftRecoveryRecord,
  shouldMarkSnapshotSaved,
  writeDraftRecoveryRecord,
  type DraftRecoveryRecord,
  type RecoverableDraft,
} from "@/lib/manuscript-draft-recovery";
import {
  MANUAL_SAVE_REQUEST_PREFIX,
} from "@/lib/manuscript-version-retention";

const AUTO_SAVE_INTERVAL_MS = 3 * 60 * 1000;

type WritingManuscriptSummary = {
  characterCount: number;
  chapterNumber: number;
  id: string;
  title: string;
  updatedAt: string;
};

type WritingManuscriptDetail = {
  body: string;
  chapterNumber: number;
  contentHtml: string | null;
  contentJson: string | null;
  editorSettings: string | null;
  id: string;
  memo: string;
  revision: number;
  title: string;
  updatedAt: string;
};

type WritingManuscriptVersionSummary = {
  bodyPreview: string;
  characterCount: number;
  createdAt: string;
  id: string;
  kind: string;
  revision: number;
  title: string;
};

type Draft = RecoverableDraft;
type DraftBackup = DraftRecoveryRecord;

type SaveConflict = {
  currentRevision: number;
  updatedAt: string;
};

type EditorSeed = {
  content: JSONContent | string;
  key: string;
};

type BusyState =
  | null
  | "save"
  | "new"
  | "chapter"
  | "project"
  | "import"
  | "load";
type LayoutMode = "draft" | "drawer" | "splitLeft" | "splitRight";
// 리디자인의 두 모드. 몰입 집필 = 원고만(draft), 도구 = 우측 도크(splitRight).
type WorkspaceMode = "immersive" | "tools";
type CompanionView =
  | "analysis"
  | "settings"
  | "memo"
  | "history"
  | "image"
  | "voice"
  | "reader"
  // Keep legacy values in the type while persisted workspace preferences migrate.
  | "chapters"
  | "insight"
  | "assistant";
type CommandMenu = null | "view" | "analysis";

type ImageReference = {
  memo: string;
  url: string;
};

const companionLabels: Record<CompanionView, string> = {
  analysis: "분석",
  chapters: "챕터",
  insight: "AI 인사이트",
  settings: "문서 설정",
  memo: "메모",
  history: "저장",
  image: "이미지 참고",
  assistant: "문장 점검",
  voice: "음성 입력",
  reader: "읽어주기",
};

const focusMvpCompanionViews = new Set<CompanionView>([
  "assistant",
  "history",
  "memo",
  "settings",
]);
const SESSION_EXPIRED_SAVE_MESSAGE =
  "로그인이 만료되었습니다. 원고를 복사해 두고 다시 로그인해 주세요.";
const CONFLICT_SAVE_MESSAGE =
  "다른 탭이나 기기에서 이 원고가 먼저 저장되었습니다. 현재 내용은 복구본으로 보관했습니다.";
const OFFLINE_SAVE_MESSAGE =
  "오프라인입니다. 현재 내용은 이 브라우저에 보관되며 연결되면 다시 저장합니다.";

type WritingWorkspaceProps = {
  initialManuscript: WritingManuscriptDetail | null;
  insight: StoryInsightData | null;
  manuscripts: WritingManuscriptSummary[];
  nextChapterNumber: number;
  projectId: string;
};

export function WritingWorkspace({
  initialManuscript,
  manuscripts,
  nextChapterNumber,
  projectId,
}: WritingWorkspaceProps) {
  const router = useRouter();
  const projectBasePath = `/projects/${projectId}`;
  const initialDraft = makeDraft(initialManuscript, nextChapterNumber);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialManuscript?.id ?? null,
  );
  const [chapterList, setChapterList] =
    useState<WritingManuscriptSummary[]>(manuscripts);
  const [draft, setDraft] = useState<Draft>(() => initialDraft);
  const [editorSeed, setEditorSeed] = useState<EditorSeed>(() =>
    makeEditorSeed(initialDraft),
  );
  const [settings, setSettings] = useState<EditorSettings>(() =>
    parseEditorSettings(initialManuscript?.editorSettings),
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<BusyState>(null);
  const busyStateRef = useRef<BusyState>(busy);
  const [editor, setEditor] = useState<Editor | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const editorSnapshotRef = useRef<RichEditorSnapshot | null>(null);
  const wordInputRef = useRef<HTMLInputElement | null>(null);
  const splitRef = useRef<HTMLDivElement | null>(null);
  const activeSplitPointerIdRef = useRef<number | null>(null);
  const previousCursorRef = useRef("");
  const previousUserSelectRef = useRef("");
  const storageLoadedRef = useRef(false);
  const imageReferenceLoadedKeyRef = useRef<string | null>(null);
  const changeSequenceRef = useRef(0);
  const pendingSaveRef = useRef<{
    manuscriptId: string | null;
    requestId: string;
    sequence: number;
  } | null>(null);
  const autoSaveDraftRef = useRef<(() => Promise<string>) | null>(null);
  const autoSaveBusyRef = useRef(false);
  const [focusMode, setFocusMode] = useState(false);
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>(
    WRITE_REDESIGN ? "splitRight" : "drawer",
  );
  const [layoutMotionReady, setLayoutMotionReady] = useState(false);
  const focusReturnLayoutRef = useRef<LayoutMode>(layoutMode);
  const [companionView, setCompanionViewState] =
    useState<CompanionView>("memo");
  const [companionPercent, setCompanionPercent] = useState(38);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [openMenu, setOpenMenu] = useState<CommandMenu>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [draftBackup, setDraftBackup] = useState<DraftBackup | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveConflict, setSaveConflict] = useState<SaveConflict | null>(null);
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  const [importError, setImportError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [chapterLoadError, setChapterLoadError] = useState<string | null>(null);
  const [loadingManuscriptId, setLoadingManuscriptId] = useState<string | null>(null);
  const [imageReference, setImageReference] = useState<ImageReference>({
    memo: "",
    url: "",
  });

  const selectedManuscript = useMemo(
    () => chapterList.find((manuscript) => manuscript.id === selectedId) ?? null,
    [chapterList, selectedId],
  );
  const characterCount = countCharacters(draft.body);
  const paragraphCount = draft.body
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean).length;
  const saveStatusLabel =
    saveError ?? (!isOnline && dirty ? OFFLINE_SAVE_MESSAGE : undefined);
  const saveStatus = saveStatusLabel
    ? "error"
    : busy === "save"
      ? "saving"
      : dirty
        ? "dirty"
        : "saved";
  const hasCompanion = layoutMode !== "draft";
  const hasDockedCompanion =
    layoutMode === "splitLeft" || layoutMode === "splitRight";
  const layoutStorageKey = `editory:write-layout-v2:${projectId}`;
  const imageStorageKey = `editory:image-reference:${projectId}`;
  const draftBackupKey = makeDraftBackupKey(projectId, draft.manuscriptId);
  const initialContent = editorSeed.content;

  useEffect(() => {
    busyStateRef.current = busy;
  }, [busy]);

  useEffect(() => {
    // Server refreshes replace the local chapter cache after create/import actions.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChapterList(manuscripts);
  }, [manuscripts]);

  useLayoutEffect(() => {
    const storedLayout = window.localStorage.getItem(layoutStorageKey);
    const storedCompanionView = window.localStorage.getItem(
      `editory:companion-view:${projectId}`,
    );
    const storedPercent = Number(
      window.localStorage.getItem(`editory:split-percent:${projectId}`),
    );

    if (isLayoutMode(storedLayout)) {
      // 리디자인에서는 몰입(draft)/도구(splitRight) 두 모드만 사용한다.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLayoutModeState(
        WRITE_REDESIGN && storedLayout !== "draft" ? "splitRight" : storedLayout,
      );
    }

    let migratedCompanion: CompanionView | null = null;
    if (isCompanionView(storedCompanionView)) {
      migratedCompanion =
        storedCompanionView === "chapters"
          ? "memo"
          : storedCompanionView === "insight" ||
              storedCompanionView === "analysis"
            ? "assistant"
            : storedCompanionView;
    }
    if (migratedCompanion) {
      setCompanionViewState(
        isVisibleCompanionView(migratedCompanion) ? migratedCompanion : "memo",
      );
    }

    if (Number.isFinite(storedPercent)) {
      setCompanionPercent(clamp(storedPercent, 24, 56));
    }

    storageLoadedRef.current = true;
    const animationFrame = window.requestAnimationFrame(() => {
      setLayoutMotionReady(true);
    });

    return () => window.cancelAnimationFrame(animationFrame);
  }, [layoutStorageKey, projectId]);

  useEffect(() => {
    if (!storageLoadedRef.current) {
      return;
    }

    window.localStorage.setItem(`editory:companion-view:${projectId}`, companionView);
  }, [companionView, projectId]);

  useEffect(() => {
    if (!storageLoadedRef.current) {
      return;
    }

    window.localStorage.setItem(
      `editory:split-percent:${projectId}`,
      String(companionPercent),
    );
  }, [companionPercent, projectId]);

  useEffect(() => {
    imageReferenceLoadedKeyRef.current = null;
    const stored = window.localStorage.getItem(imageStorageKey);
    let cancelled = false;
    let nextReference: ImageReference = { memo: "", url: "" };
    const applyLoadedReference = () => {
      if (cancelled) {
        return;
      }

      setImageReference(nextReference);
      imageReferenceLoadedKeyRef.current = imageStorageKey;
    };

    if (stored) {
      try {
        const parsed = JSON.parse(stored) as Partial<ImageReference>;
        nextReference = {
          memo: typeof parsed.memo === "string" ? parsed.memo : "",
          url: typeof parsed.url === "string" ? parsed.url : "",
        };
      } catch {
        nextReference = { memo: "", url: "" };
      }
    }

    queueMicrotask(applyLoadedReference);

    return () => {
      cancelled = true;
    };
  }, [imageStorageKey]);

  useEffect(() => {
    if (imageReferenceLoadedKeyRef.current !== imageStorageKey) {
      return;
    }

    if (!imageReference.url && !imageReference.memo) {
      window.localStorage.removeItem(imageStorageKey);
      return;
    }

    window.localStorage.setItem(imageStorageKey, JSON.stringify(imageReference));
  }, [imageReference, imageStorageKey]);

  useEffect(() => {
    let cancelled = false;
    const backup = readDraftRecoveryRecord(window.localStorage, draftBackupKey);

    queueMicrotask(() => {
      if (!cancelled) {
        setDraftBackup(backup);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [draftBackupKey]);

  useEffect(() => {
    return () => {
      document.body.style.cursor = previousCursorRef.current;
      document.body.style.userSelect = previousUserSelectRef.current;
    };
  }, []);

  function updateSplitPercentFromClientX(clientX: number) {
    const rect = splitRef.current?.getBoundingClientRect();

    if (!rect || rect.width <= 0) {
      return;
    }

    const rawPercent =
      layoutMode === "splitRight"
        ? ((rect.right - clientX) / rect.width) * 100
        : ((clientX - rect.left) / rect.width) * 100;
    setCompanionPercent(clamp(rawPercent, 24, 56));
  }

  function beginSplitDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!hasDockedCompanion || (event.pointerType === "mouse" && event.button !== 0)) {
      return;
    }

    event.preventDefault();
    activeSplitPointerIdRef.current = event.pointerId;
    previousCursorRef.current = document.body.style.cursor;
    previousUserSelectRef.current = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    setDraggingSplit(true);
    updateSplitPercentFromClientX(event.clientX);
  }

  function moveSplitDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (activeSplitPointerIdRef.current !== event.pointerId) {
      return;
    }

    event.preventDefault();
    updateSplitPercentFromClientX(event.clientX);
  }

  function endSplitDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (activeSplitPointerIdRef.current !== event.pointerId) {
      return;
    }

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    activeSplitPointerIdRef.current = null;
    setDraggingSplit(false);
    document.body.style.cursor = previousCursorRef.current;
    document.body.style.userSelect = previousUserSelectRef.current;
  }

  function handleSplitKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }

    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const signedStep = layoutMode === "splitRight" ? -direction * 4 : direction * 4;
    setCompanionPercent((current) => clamp(current + signedStep, 24, 56));
  }

  function setLayoutMode(nextMode: LayoutMode) {
    setLayoutModeState(nextMode);
    window.localStorage.setItem(layoutStorageKey, nextMode);
    setOpenMenu(null);
  }

  function enterFocusMode() {
    focusReturnLayoutRef.current = layoutMode;
    setOpenMenu(null);
    setFocusMode(true);
  }

  function exitFocusMode() {
    if (!focusMode) {
      return;
    }

    setLayoutModeState(focusReturnLayoutRef.current);
    setFocusMode(false);
  }

  function setCompanionView(nextView: CompanionView) {
    setCompanionViewState(isVisibleCompanionView(nextView) ? nextView : "memo");

    if (layoutMode === "draft") {
      setLayoutMode(WRITE_REDESIGN ? "splitRight" : "drawer");
    }

    setOpenMenu(null);
  }

  const workspaceMode: WorkspaceMode =
    layoutMode === "draft" ? "immersive" : "tools";

  function setWorkspaceMode(nextMode: WorkspaceMode) {
    setLayoutMode(nextMode === "immersive" ? "draft" : "splitRight");
  }

  function markDraftDirty() {
    changeSequenceRef.current += 1;
    setDirty(true);
  }

  function updateDraft(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
    markDraftDirty();
  }

  function updateSettings(next: EditorSettings) {
    setSettings(next);
    markDraftDirty();
  }

  function handleEditorChange(snapshot: RichEditorSnapshot) {
    editorSnapshotRef.current = snapshot;
    setDraft((current) => ({ ...current, ...snapshot }));
    markDraftDirty();
  }

  function handleEditorReady(nextEditor: Editor | null) {
    // tiptap v3는 이전 인스턴스를 setTimeout으로 지연 파괴하므로, 리마운트 시
    // 이전 에디터의 onDestroy(null)가 새 에디터 등록 "뒤"에 도착한다.
    // 살아있는 현재 에디터를 null로 덮어쓰지 않도록 무시한다.
    if (!nextEditor && editorRef.current && !editorRef.current.isDestroyed) {
      return;
    }

    editorRef.current = nextEditor;
    setEditor(nextEditor);

    if (nextEditor) {
      editorSnapshotRef.current = makeEditorSnapshot(nextEditor);
    }
  }

  const getCurrentDraftSnapshot = useCallback((): Draft => {
    const liveEditor = editorRef.current ?? editor;
    const editorSnapshot = liveEditor
      ? makeEditorSnapshot(liveEditor)
      : editorSnapshotRef.current;

    return {
      ...draft,
      body: editorSnapshot?.body ?? draft.body,
      contentHtml: editorSnapshot?.contentHtml ?? draft.contentHtml,
      contentJson: editorSnapshot?.contentJson ?? draft.contentJson,
    };
  }, [draft, editor]);

  const saveDraftBackup = useCallback((
    nextDraft: Draft,
    pendingRequestId = pendingSaveRef.current?.requestId ?? null,
    reveal = false,
  ) => {
    const backup: DraftBackup = {
      draft: nextDraft,
      editorSettings: JSON.stringify(settings),
      pendingRequestId,
      savedAt: new Date().toISOString(),
    };

    const stored = writeDraftRecoveryRecord(
      window.localStorage,
      makeDraftBackupKey(projectId, nextDraft.manuscriptId),
      backup,
    );

    if (stored && reveal) {
      setDraftBackup(backup);
    }

    return stored;
  }, [projectId, settings]);

  function restoreDraftBackup() {
    if (!draftBackup) {
      return;
    }

    setDraft(draftBackup.draft);
    setSelectedId(draftBackup.draft.manuscriptId);
    setEditorSeed(makeEditorSeed(draftBackup.draft));
    setSettings(parseEditorSettings(draftBackup.editorSettings));
    pendingSaveRef.current = draftBackup.pendingRequestId
      ? {
          manuscriptId: draftBackup.draft.manuscriptId,
          requestId: draftBackup.pendingRequestId,
          sequence: changeSequenceRef.current + 1,
        }
      : null;
    markDraftDirty();
    setSaveError(null);
    setSaveConflict(null);
    setDraftBackup(null);
  }

  function dismissDraftBackup() {
    if (!window.confirm("이 브라우저에 보관된 복구본을 삭제할까요?")) {
      return;
    }

    removeDraftRecoveryRecord(window.localStorage, draftBackupKey);
    setDraftBackup(null);
  }

  function handleInsertVoiceText(text: string) {
    const trimmedText = text.trim();

    if (!trimmedText) {
      return;
    }

    const liveEditor = editorRef.current ?? editor;

    if (liveEditor && !liveEditor.isDestroyed) {
      liveEditor.chain().focus().insertContent(plainTextToTiptapContent(trimmedText)).run();

      const snapshot = makeEditorSnapshot(liveEditor);
      editorSnapshotRef.current = snapshot;
      setDraft((current) => ({ ...current, ...snapshot }));
      markDraftDirty();
      return;
    }

    // TODO: 추후 커서 위치 삽입 개선.
    const nextBody = appendPlainTextBlock(draft.body, trimmedText);
    setDraft((current) => ({
      ...current,
      body: nextBody,
      contentHtml: plainTextToHtml(nextBody),
      contentJson: JSON.stringify({
        type: "doc",
        content: plainTextToTiptapContent(nextBody),
      }),
    }));
    markDraftDirty();
  }

  function getSelectedEditorText() {
    const liveEditor = editorRef.current ?? editor;

    if (!liveEditor || liveEditor.isDestroyed) {
      return "";
    }

    const { from, to } = liveEditor.state.selection;

    if (from === to) {
      return "";
    }

    return liveEditor.state.doc.textBetween(from, to, "\n").trim();
  }

  function getFullEditorText() {
    const liveEditor = editorRef.current ?? editor;

    if (liveEditor && !liveEditor.isDestroyed) {
      return liveEditor.getText().trim();
    }

    return draft.body.trim();
  }

  function applyLoadedManuscript(manuscript: WritingManuscriptDetail) {
    const nextDraft = makeDraft(manuscript, nextChapterNumber);

    changeSequenceRef.current = 0;
    pendingSaveRef.current = null;
    setSelectedId(manuscript.id);
    setDraft(nextDraft);
    setEditorSeed(makeEditorSeed(nextDraft));
    setSettings(parseEditorSettings(manuscript.editorSettings));
    setDirty(false);
    setEditor(null);
    setLastSavedAt(null);
    setSaveError(null);
    setSaveConflict(null);
  }

  async function selectManuscript(manuscriptId: string) {
    if (manuscriptId === selectedId || busy !== null) {
      return;
    }

    if (dirty && !window.confirm("저장하지 않은 변경을 버리고 이동할까요?")) {
      return;
    }

    const chapter = chapterList.find((item) => item.id === manuscriptId);
    if (!chapter) {
      return;
    }

    try {
      setBusy("load");
      setLoadingManuscriptId(manuscriptId);
      setChapterLoadError(null);
      const manuscript = await loadWritingManuscript({ projectId, manuscriptId });

      if (!manuscript) {
        setChapterLoadError("챕터를 불러오지 못했습니다.");
        return;
      }

      applyLoadedManuscript(manuscript);
      window.history.replaceState(
        null,
        "",
        withBasePath(`${projectBasePath}/write?manuscriptId=${manuscriptId}`),
      );
    } catch (error) {
      setChapterLoadError(
        error instanceof Error
          ? error.message
          : "챕터를 불러오는 중 오류가 발생했습니다.",
      );
    } finally {
      setLoadingManuscriptId(null);
      setBusy(null);
    }
  }

  /** 성공·사용자 취소 시 null, 실패 시 패널에 보여줄 오류 메시지를 반환한다. */
  async function handleRestoreVersion(version: {
    id: string;
    revision: number;
  }): Promise<string | null> {
    if (busy !== null) {
      return null;
    }

    if (!draft.manuscriptId || draft.revision === null) {
      return "원고를 먼저 저장해야 복원할 수 있습니다.";
    }

    const confirmed = window.confirm(
      `이 시점의 내용으로 되돌릴까요?\n\n현재 저장된 내용도 버전 기록에 남아 언제든 다시 돌아올 수 있습니다.${
        dirty ? "\n저장하지 않은 최근 변경은 사라집니다." : ""
      }`,
    );

    if (!confirmed) {
      return null;
    }

    try {
      setBusy("load");
      const result = await restoreWritingManuscriptVersion({
        expectedRevision: draft.revision,
        manuscriptId: draft.manuscriptId,
        projectId,
        requestId: window.crypto.randomUUID(),
        versionId: version.id,
      });

      if (!result.ok) {
        if (result.error === "session-expired") {
          return SESSION_EXPIRED_SAVE_MESSAGE;
        }

        if (result.error === "conflict") {
          return "다른 탭이나 기기에서 이 원고가 먼저 저장되었습니다. 챕터를 다시 불러온 뒤 복원해 주세요.";
        }

        return "버전 복원에 실패했습니다. 잠시 후 다시 시도해 주세요.";
      }

      const manuscript = result.manuscript;
      applyLoadedManuscript(manuscript);
      setChapterList((current) =>
        current.map((chapter) =>
          chapter.id === manuscript.id
            ? {
                ...chapter,
                chapterNumber: manuscript.chapterNumber,
                characterCount: countCharacters(manuscript.body),
                title: manuscript.title,
                updatedAt: manuscript.updatedAt,
              }
            : chapter,
        ),
      );
      return null;
    } catch {
      return "버전 복원 중 오류가 발생했습니다. 연결 상태를 확인해 주세요.";
    } finally {
      setBusy(null);
    }
  }

  const persistDraft = useCallback(async (saveKind: "auto" | "manual" = "auto") => {
    const currentDraft = getCurrentDraftSnapshot();
    const title = currentDraft.title.trim();

    if (!title) {
      throw new Error("챕터 제목을 입력해 주세요.");
    }

    const draftSnapshot = {
      ...currentDraft,
      title,
    };
    const capturedChangeSequence = changeSequenceRef.current;
    const reusableRequest = pendingSaveRef.current;
    // 수동 저장은 requestId 접두사로 표시된다 — 버전 기록 보존 정책이 "저장 파일"로 구분한다.
    const requestId =
      reusableRequest &&
      reusableRequest.manuscriptId === draftSnapshot.manuscriptId &&
      reusableRequest.sequence === capturedChangeSequence
        ? reusableRequest.requestId
        : `${saveKind === "manual" ? MANUAL_SAVE_REQUEST_PREFIX : ""}${window.crypto.randomUUID()}`;

    pendingSaveRef.current = {
      manuscriptId: draftSnapshot.manuscriptId,
      requestId,
      sequence: capturedChangeSequence,
    };
    saveDraftBackup(draftSnapshot, requestId);

    try {
      const saved = await saveWritingManuscript({
        projectId,
        manuscriptId: draftSnapshot.manuscriptId,
        expectedRevision: draftSnapshot.revision,
        requestId,
        chapterNumber: draftSnapshot.chapterNumber,
        title,
        body: draftSnapshot.body,
        contentHtml: draftSnapshot.contentHtml,
        contentJson: draftSnapshot.contentJson,
        editorSettings: JSON.stringify(settings),
        memo: draftSnapshot.memo,
      });

      if (!saved.ok) {
        if (saved.error === "conflict") {
          pendingSaveRef.current = null;
          setSaveConflict({
            currentRevision: saved.currentRevision,
            updatedAt: saved.updatedAt,
          });
          setSaveError(CONFLICT_SAVE_MESSAGE);
          saveDraftBackup(draftSnapshot, null, true);

          const conflictError = new Error(CONFLICT_SAVE_MESSAGE);
          conflictError.name = "ManuscriptSaveConflictError";
          throw conflictError;
        }

        throw new Error(SESSION_EXPIRED_SAVE_MESSAGE);
      }

      pendingSaveRef.current = null;
      setSaveError(null);
      setSaveConflict(null);
      setSelectedId(saved.manuscriptId);
      setChapterList((current) => {
        const savedChapter: WritingManuscriptSummary = {
          characterCount: countCharacters(draftSnapshot.body),
          chapterNumber: draftSnapshot.chapterNumber,
          id: saved.manuscriptId,
          title,
          updatedAt: saved.updatedAt,
        };
        const next = current.some((chapter) => chapter.id === saved.manuscriptId)
          ? current.map((chapter) =>
              chapter.id === saved.manuscriptId
                ? { ...chapter, ...savedChapter }
                : chapter,
            )
          : [...current, savedChapter];

        return next.sort((a, b) => a.chapterNumber - b.chapterNumber);
      });
      const snapshotFullySaved = shouldMarkSnapshotSaved(
        capturedChangeSequence,
        changeSequenceRef.current,
      );
      setDraft((current) => ({
        ...current,
        manuscriptId: saved.manuscriptId,
        revision: saved.revision,
        ...(snapshotFullySaved ? { title } : {}),
      }));

      if (snapshotFullySaved) {
        removeDraftRecoveryRecord(window.localStorage, draftBackupKey);
        removeDraftRecoveryRecord(
          window.localStorage,
          makeDraftBackupKey(projectId, saved.manuscriptId),
        );
        setDraftBackup(null);
        setDirty(false);
      } else {
        const latestDraft = {
          ...getCurrentDraftSnapshot(),
          manuscriptId: saved.manuscriptId,
          revision: saved.revision,
        };

        saveDraftBackup(latestDraft, null);
        setDirty(true);
      }

      setLastSavedAt(saved.updatedAt);

      if (!draftSnapshot.manuscriptId) {
        window.history.replaceState(
          null,
          "",
          withBasePath(
            `${projectBasePath}/write?manuscriptId=${saved.manuscriptId}`,
          ),
        );
      }

      return saved.manuscriptId;
    } catch (error) {
      if (!isConflictSaveError(error)) {
        saveDraftBackup(draftSnapshot, requestId, true);
        setSaveError(
          isSessionExpiredSaveError(error)
            ? SESSION_EXPIRED_SAVE_MESSAGE
            : !navigator.onLine
              ? OFFLINE_SAVE_MESSAGE
              : "원고를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.",
        );
      }

      throw error;
    }
  }, [
    projectBasePath,
    draftBackupKey,
    getCurrentDraftSnapshot,
    projectId,
    saveDraftBackup,
    settings,
  ]);

  useEffect(() => {
    autoSaveDraftRef.current = () => persistDraft("auto");
  }, [persistDraft]);

  async function handleSave() {
    try {
      setBusy("save");
      await persistDraft("manual");
    } catch (error) {
      if (!isSessionExpiredSaveError(error)) {
        setSaveError(
          error instanceof Error && error.message
            ? error.message
            : "원고를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.",
        );
      }
    } finally {
      setBusy(null);
    }
  }

  async function loadServerVersionAfterConflict() {
    if (!saveConflict || !draft.manuscriptId || busy !== null) {
      return;
    }

    saveDraftBackup(getCurrentDraftSnapshot(), null, true);

    try {
      setBusy("load");
      const manuscript = await loadWritingManuscript({
        projectId,
        manuscriptId: draft.manuscriptId,
      });

      if (!manuscript) {
        setSaveError("서버의 최신 원고를 불러오지 못했습니다.");
        return;
      }

      applyLoadedManuscript(manuscript);
    } catch {
      setSaveError("서버의 최신 원고를 불러오지 못했습니다.");
    } finally {
      setBusy(null);
    }
  }

  function keepLocalDraftAfterConflict() {
    if (!saveConflict) {
      return;
    }

    const confirmed = window.confirm(
      "서버의 최신 내용은 버전 기록에 보존됩니다. 현재 브라우저의 내용을 새 버전으로 저장할까요?",
    );

    if (!confirmed) {
      return;
    }

    pendingSaveRef.current = null;
    setDraft((current) => ({
      ...current,
      revision: saveConflict.currentRevision,
    }));
    setSaveConflict(null);
    setSaveError(null);
    markDraftDirty();
  }

  async function handleCreateChapter() {
    if (dirty && !window.confirm("현재 변경 사항을 저장하지 않고 새 챕터를 만들까요?")) {
      return;
    }

    try {
      setOpenMenu(null);
      setBusy("new");
      const result = await createBlankManuscript(projectId);
      const manuscript = await loadWritingManuscript({
        projectId,
        manuscriptId: result.manuscriptId,
      });

      if (!manuscript) {
        throw new Error("새 챕터를 불러오지 못했습니다.");
      }

      applyLoadedManuscript(manuscript);
      window.history.replaceState(
        null,
        "",
        withBasePath(
          `${projectBasePath}/write?manuscriptId=${result.manuscriptId}`,
        ),
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function handleOpenWordImport() {
    setOpenMenu(null);
    setImportError(null);
    wordInputRef.current?.click();
  }

  async function handleImportWordFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;

    if (!file) {
      return;
    }

    try {
      setBusy("import");
      setImportError(null);

      if (dirty) {
        const shouldSave = window.confirm(
          "현재 변경사항을 저장한 뒤 Word 문서를 가져올까요?",
        );

        if (!shouldSave) {
          return;
        }

        await persistDraft();
      }

      const formData = new FormData();
      formData.append("projectId", projectId);
      formData.append("file", file);

      const result = await importWordManuscript(formData);

      if (!result.ok) {
        setImportError(result.error ?? "Word 문서를 가져오지 못했습니다.");
        return;
      }

      const importedManuscriptId = result.manuscriptId;

      if (!importedManuscriptId) {
        setImportError("가져온 원고를 찾지 못했습니다.");
        return;
      }

      const manuscript = await loadWritingManuscript({
        projectId,
        manuscriptId: importedManuscriptId,
      });

      if (!manuscript) {
        setImportError("가져온 원고를 불러오지 못했습니다.");
        return;
      }

      applyLoadedManuscript(manuscript);
      window.history.replaceState(
        null,
        "",
        withBasePath(
          `${projectBasePath}/write?manuscriptId=${importedManuscriptId}`,
        ),
      );
      router.refresh();
    } catch (error) {
      setImportError(
        error instanceof Error
          ? error.message
          : "Word 문서를 가져오는 중 오류가 발생했습니다.",
      );
    } finally {
      input.value = "";
      setBusy(null);
    }
  }

  async function handleAnalyzeChapter() {
    if (!confirmAnalysisCost("현재 챕터 분석")) {
      return;
    }

    try {
      setBusy("chapter");
      setAnalysisError(null);
      const manuscriptId = await persistDraft();
      const result = await analyzeChapterFromWorkspace({ projectId, manuscriptId });

      if (!result.ok) {
        setAnalysisError(result.error);
        return;
      }

      router.push(`${projectBasePath}/analysis?scope=chapter`);
      router.refresh();
    } catch (error) {
      if (!isSessionExpiredSaveError(error)) {
        setAnalysisError("분석을 실행하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleAnalyzeProject() {
    if (!confirmAnalysisCost("전체 프로젝트 분석")) {
      return;
    }

    try {
      setBusy("project");
      setAnalysisError(null);
      await persistDraft();
      const result = await analyzeProjectFromWorkspace(projectId);

      if (!result.ok) {
        setAnalysisError(result.error);
        return;
      }

      router.push(`${projectBasePath}/analysis`);
      router.refresh();
    } catch (error) {
      if (!isSessionExpiredSaveError(error)) {
        setAnalysisError("분석을 실행하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    if (!dirty) {
      return;
    }

    const timer = window.setTimeout(() => {
      saveDraftBackup(getCurrentDraftSnapshot());
    }, 250);

    return () => window.clearTimeout(timer);
  }, [dirty, draft, getCurrentDraftSnapshot, saveDraftBackup, settings]);

  useEffect(() => {
    function persistLocalRecovery() {
      if (dirty) {
        saveDraftBackup(getCurrentDraftSnapshot());
      }
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty) {
        return;
      }

      persistLocalRecovery();
      event.preventDefault();
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        persistLocalRecovery();
      }
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [dirty, getCurrentDraftSnapshot, saveDraftBackup]);

  useEffect(() => {
    function handleOffline() {
      setIsOnline(false);

      if (dirty) {
        saveDraftBackup(getCurrentDraftSnapshot());
        setSaveError(OFFLINE_SAVE_MESSAGE);
      }
    }

    function handleOnline() {
      setIsOnline(true);

      if (dirty && !saveConflict) {
        setSaveError(null);
      }
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [dirty, getCurrentDraftSnapshot, saveConflict, saveDraftBackup]);

  useEffect(() => {
    if (!dirty || saveError) {
      return;
    }

    const timer = window.setInterval(() => {
      void (async () => {
        if (
          autoSaveBusyRef.current ||
          busyStateRef.current !== null ||
          !autoSaveDraftRef.current
        ) {
          return;
        }

        try {
          autoSaveBusyRef.current = true;
          busyStateRef.current = "save";
          setBusy("save");
          await autoSaveDraftRef.current();
        } catch {
          // persistDraft가 저장 상태 배지와 localStorage 백업을 처리합니다.
        } finally {
          autoSaveBusyRef.current = false;
          busyStateRef.current = null;
          setBusy(null);
        }
      })();
    }, AUTO_SAVE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [dirty, saveError]);

  useEffect(() => {
    if (!WRITE_REDESIGN) {
      return;
    }

    // 프로젝트 네비 폭은 사용자가 정한 상태를 유지하고, 포커스만 완전히 숨긴다.
    window.dispatchEvent(
      new CustomEvent(SIDEBAR_COLLAPSE_EVENT, {
        detail: {
          collapsed: focusMode,
          hidden: focusMode,
        },
      }),
    );
  }, [focusMode]);

  useEffect(() => {
    if (!WRITE_REDESIGN) {
      return;
    }

    return () => {
      window.dispatchEvent(
        new CustomEvent(SIDEBAR_COLLAPSE_EVENT, {
          detail: { collapsed: false, hidden: false },
        }),
      );
    };
  }, []);

  useEffect(() => {
    if (!WRITE_REDESIGN) {
      return;
    }

    function handleModeShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setFocusMode(false);
        setLayoutModeState((current) => {
          const nextMode = current === "draft" ? "splitRight" : "draft";
          window.localStorage.setItem(layoutStorageKey, nextMode);
          return nextMode;
        });
      }
    }

    window.addEventListener("keydown", handleModeShortcut);

    return () => window.removeEventListener("keydown", handleModeShortcut);
  }, [layoutStorageKey]);

  useEffect(() => {
    if (!WRITE_REDESIGN || !focusMode) {
      return;
    }

    // 에디터 밖에서도 Esc로 포커스 모드를 나갈 수 있게 한다.
    function handleFocusEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLayoutModeState(focusReturnLayoutRef.current);
        setFocusMode(false);
      }
    }

    window.addEventListener("keydown", handleFocusEscape);

    return () => window.removeEventListener("keydown", handleFocusEscape);
  }, [focusMode]);

  useEffect(() => {
    if (!WRITE_REDESIGN || !focusMode) {
      return;
    }

    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflowY = document.documentElement.style.overflowY;
    const previousDocumentScrollbarGutter =
      document.documentElement.style.scrollbarGutter;
    const themeToggle = document.querySelector<HTMLElement>(".theme-toggle");
    const themeToggleWasHidden = themeToggle?.hidden ?? false;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflowY = "hidden";
    document.documentElement.style.scrollbarGutter = "auto";
    if (themeToggle) {
      themeToggle.hidden = true;
    }

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflowY = previousDocumentOverflowY;
      document.documentElement.style.scrollbarGutter =
        previousDocumentScrollbarGutter;
      if (themeToggle) {
        themeToggle.hidden = themeToggleWasHidden;
      }
    };
  }, [focusMode]);

  const commandBar = (
    <header className="mb-4 rounded-2xl border border-[var(--line)] bg-white px-3 py-3 shadow-sm">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
            쓰기
          </p>
          <h1 className="mt-1 truncate text-lg font-bold text-[#1d2320]">
            {draft.title || "새 챕터"}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {draft.chapterNumber}장 · {formatNumber(characterCount)}자 ·{" "}
            {formatNumber(paragraphCount)}문단 · {dirty ? "변경사항 있음" : "저장됨"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CommandMenuButton
            label="보기"
            menu="view"
            onToggle={setOpenMenu}
            openMenu={openMenu}
          >
            <MenuItem
              active={layoutMode === "draft"}
              icon={<BookOpen aria-hidden="true" className="h-4 w-4" />}
              onClick={() => setLayoutMode("draft")}
            >
              원고만
            </MenuItem>
            <MenuItem
              active={layoutMode === "drawer"}
              icon={<PanelTopOpen aria-hidden="true" className="h-4 w-4" />}
              onClick={() => setLayoutMode("drawer")}
            >
              위에서 여는 보조창
            </MenuItem>
            <MenuItem
              active={layoutMode === "splitLeft"}
              icon={<PanelLeft aria-hidden="true" className="h-4 w-4" />}
              onClick={() => setLayoutMode("splitLeft")}
            >
              왼쪽 보조창 + 원고
            </MenuItem>
            <MenuItem
              active={layoutMode === "splitRight"}
              icon={<PanelRight aria-hidden="true" className="h-4 w-4" />}
              onClick={() => setLayoutMode("splitRight")}
            >
              원고 + 오른쪽 보조창
            </MenuItem>
            <MenuDivider />
            <MenuItem
              icon={<ArrowLeftRight aria-hidden="true" className="h-4 w-4" />}
              onClick={() => {
                setCompanionPercent(50);
                setOpenMenu(null);
              }}
            >
              1:1로 나누기
            </MenuItem>
          </CommandMenuButton>

          <button
            aria-controls="writing-companion-drawer"
            aria-expanded={layoutMode === "drawer" && companionView === "assistant"}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white px-3 text-sm font-semibold transition hover:border-[#9aa6a0]"
            onClick={() => {
              if (layoutMode === "drawer" && companionView === "assistant") {
                setLayoutMode("draft");
                return;
              }

              setCompanionViewState("assistant");
              setLayoutMode("drawer");
            }}
            type="button"
          >
            <PanelTopOpen aria-hidden="true" className="h-4 w-4" />
            문장 점검
            <ChevronDown
              aria-hidden="true"
              className={clsx(
                "h-4 w-4 transition",
                layoutMode === "drawer" &&
                  companionView === "assistant" &&
                  "rotate-180",
              )}
            />
          </button>

          <CommandMenuButton
            label="AI 분석"
            menu="analysis"
            onToggle={setOpenMenu}
            openMenu={openMenu}
            tone="cost"
          >
            <MenuItem
              cost
              description="저장 후 현재 챕터를 AI로 분석합니다."
              icon={<Sparkles aria-hidden="true" className="h-4 w-4" />}
              onClick={handleAnalyzeChapter}
            >
              현재 챕터 분석
            </MenuItem>
            <MenuItem
              cost
              description="전체 챕터를 AI로 분석하므로 비용이 더 들 수 있습니다."
              icon={<BarChart3 aria-hidden="true" className="h-4 w-4" />}
              onClick={handleAnalyzeProject}
            >
              전체 프로젝트 분석
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={() => router.push(`${projectBasePath}/analysis`)}>
              최신 리포트 보기
            </MenuItem>
          </CommandMenuButton>

          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white px-3 text-sm font-semibold transition hover:border-[#9aa6a0]"
            onClick={enterFocusMode}
            type="button"
          >
            <Focus aria-hidden="true" className="h-4 w-4" />
            포커스
          </button>

          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white px-3 text-sm font-semibold transition hover:border-[#9aa6a0] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy !== null}
            onClick={handleSave}
            type="button"
          >
            <Save aria-hidden="true" className="h-4 w-4" />
            {busy === "save" ? "저장 중" : "저장"}
          </button>
        </div>
      </div>
    </header>
  );

  const redesignTopBar = (
    <header className="relative z-30 flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-white px-2.5 py-2 shadow-sm">
      <ChapterDropdown
        busy={busy}
        chapters={chapterList}
        currentChapterNumber={draft.chapterNumber}
        currentTitle={draft.title}
        loadingManuscriptId={loadingManuscriptId}
        onCreateChapter={handleCreateChapter}
        onImportWord={handleOpenWordImport}
        onSelectChapter={selectManuscript}
        selectedId={selectedId}
      />

      <div className="min-w-2 flex-1" />

      <div className="hidden md:block">
        <ModeSwitch
          focusActive={focusMode}
          mode={workspaceMode}
          onChange={setWorkspaceMode}
          onFocusMode={enterFocusMode}
        />
      </div>

      <div className="min-w-2 flex-1" />

      <div className="hidden sm:block">
        <SaveStatusBadge label={saveStatusLabel} status={saveStatus} />
      </div>

      <div className="md:hidden">
        <ModeSwitch
          compact
          focusActive={focusMode}
          mode={workspaceMode}
          onChange={setWorkspaceMode}
          onFocusMode={enterFocusMode}
        />
      </div>

      <WorkspaceMoreMenu
        busy={busy}
        onAnalyzeChapter={handleAnalyzeChapter}
        onAnalyzeProject={handleAnalyzeProject}
        onImportWord={handleOpenWordImport}
        onOpenReport={() => router.push(`${projectBasePath}/analysis`)}
        onSave={handleSave}
      />
    </header>
  );

  const manuscriptEditor = (
    <div>
      <RichManuscriptEditor
        bubbleToolbar={WRITE_REDESIGN}
        fillViewport={WRITE_REDESIGN && focusMode}
        initialContent={initialContent}
        key={editorSeed.key}
        onChange={handleEditorChange}
        onEditorReady={handleEditorReady}
        onEscapeFocusMode={exitFocusMode}
        onSaveShortcut={handleSave}
        settings={settings}
      />
    </div>
  );

  const editorPanel = (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-sm">
      <EditorToolbar busy={busy} editor={editor} />

      <div className="border-b border-[var(--line)] px-5 py-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1">
            <input
              className="w-full border-0 bg-transparent p-0 text-2xl font-bold outline-none"
              maxLength={160}
              onChange={(event) => updateDraft({ title: event.target.value })}
              value={draft.title}
            />
          </div>
          <SaveStatusBadge label={saveStatusLabel} status={saveStatus} />
        </div>
      </div>

      {manuscriptEditor}

      <WritingStatsBar
        characterCount={characterCount}
        paragraphCount={paragraphCount}
        showCharacterCount={settings.showCharacterCount}
      />
    </section>
  );

  const toolbarVisible = workspaceMode === "tools" && !focusMode;
  const redesignEditorPanel = (
    <section
      className={clsx(
        "min-w-0",
        workspaceMode === "tools" &&
          "rounded-2xl border border-[var(--line)] bg-white shadow-sm",
        focusMode && "min-h-screen rounded-none border-0 shadow-none",
      )}
    >
      {/* 서식 툴바 — 마운트 토글 대신 높이 접힘으로 전환해 본문이 튀지 않게 한다 */}
      <div
        className={clsx(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-in-out",
          toolbarVisible
            ? "[grid-template-rows:1fr]"
            : "[grid-template-rows:0fr] opacity-0",
        )}
      >
        <div className={clsx("min-h-0 overflow-hidden", !toolbarVisible && "invisible")}>
          <EditorToolbar busy={busy} editor={editor} />
        </div>
      </div>

      <div
        className={clsx(
          focusMode &&
            "min-h-screen [&_.story-editor-shell]:min-h-screen",
        )}
      >
        {manuscriptEditor}
      </div>

    </section>
  );

  // 리디자인에서는 포커스도 같은 레이아웃 시스템 안에서 처리한다(트리 교체 없음).
  if (focusMode && !WRITE_REDESIGN) {
    return (
      <VoiceMicProvider>
        <FocusModeShell onExit={exitFocusMode}>
          {manuscriptEditor}
        </FocusModeShell>
      </VoiceMicProvider>
    );
  }

  const companionPanel = WRITE_REDESIGN || hasCompanion ? (
    <CompanionPanel
      busy={busy}
      chapterLoadError={chapterLoadError}
      characterCount={characterCount}
      companionView={companionView}
      dirty={dirty}
      draft={draft}
      lastSavedAt={lastSavedAt}
      loadingManuscriptId={loadingManuscriptId}
      manuscripts={chapterList}
      onCreateChapter={handleCreateChapter}
      onClose={() => setLayoutMode("draft")}
      onDock={() => setLayoutMode("splitLeft")}
      onImportWord={handleOpenWordImport}
      onInsertVoiceText={handleInsertVoiceText}
      onMemoChange={(memo) => updateDraft({ memo })}
      onOpenDrawer={() => setLayoutMode("drawer")}
      onRestoreVersion={handleRestoreVersion}
      onSelectChapter={selectManuscript}
      onSettingsChange={updateSettings}
      onViewChange={setCompanionView}
      projectId={projectId}
      getFullEditorText={getFullEditorText}
      getSelectedEditorText={getSelectedEditorText}
      imageReference={imageReference}
      paragraphCount={paragraphCount}
      selectedId={selectedId}
      selectedManuscript={selectedManuscript}
      settings={settings}
      layout={layoutMode === "drawer" ? "drawer" : "side"}
      onImageReferenceChange={setImageReference}
      variant={WRITE_REDESIGN ? "dock" : "legacy"}
    />
  ) : null;
  const companionStyle = { flex: `0 0 ${companionPercent}%` };
  const editorStyle = hasDockedCompanion
    ? { flex: "1 1 0%" }
    : undefined;
  const splitHandle = WRITE_REDESIGN || hasDockedCompanion ? (
    <SplitHandle
      dragging={draggingSplit}
      onKeyDown={handleSplitKeyDown}
      onPointerCancel={endSplitDrag}
      onPointerDown={beginSplitDrag}
      onPointerMove={moveSplitDrag}
      onPointerUp={endSplitDrag}
      value={companionPercent}
    />
  ) : null;
  // 도크 열림 상태 — 포커스에서는 도구 모드였더라도 닫힌다.
  const dockOpen = workspaceMode === "tools" && !focusMode;

  return (
    <VoiceMicProvider>
      <div
        className={clsx(
          "min-h-[calc(100vh-32px)]",
          focusMode &&
            "fixed inset-0 z-50 min-h-0 overflow-y-auto bg-[var(--editor-shell)] [scrollbar-gutter:stable_both-edges]",
        )}
        data-writing-focus={focusMode ? "true" : undefined}
      >
      <input
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={handleImportWordFile}
        ref={wordInputRef}
        type="file"
      />
      {WRITE_REDESIGN ? (
        /* 포커스에서 상단 바는 높이가 접히며 위로 밀려 나간다 (마운트 유지) */
        <div
          className={clsx(
            "grid transition-[grid-template-rows,opacity,margin] duration-300 ease-in-out",
            focusMode
              ? "mb-0 [grid-template-rows:0fr] opacity-0"
              : "mb-4 [grid-template-rows:1fr]",
          )}
        >
          <div className={clsx("min-h-0", focusMode && "overflow-hidden")}>
            {redesignTopBar}
          </div>
        </div>
      ) : (
        commandBar
      )}

      {WRITE_REDESIGN ? (
        <button
          aria-label="포커스 종료"
          className={clsx(
            "fixed top-5 z-[60] inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] shadow-sm transition-[opacity,background-color,color] duration-300 hover:bg-[var(--panel)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
            focusMode ? "opacity-100 delay-150" : "pointer-events-none opacity-0",
          )}
          data-testid="focus-exit-button"
          onClick={exitFocusMode}
          style={{
            right: "calc(1.25rem + 15px)",
          }}
          title="포커스 종료 (Esc)"
          type="button"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      ) : null}

      {!focusMode && importError ? (
        <div className="mb-4 rounded-xl border border-[#efcaca] bg-[#fff7f7] px-4 py-3 text-sm font-semibold text-[var(--danger)]">
          {importError}
        </div>
      ) : null}

      {!focusMode && analysisError ? (
        <div
          className="mb-4 rounded-xl border border-[#efcaca] bg-[#fff7f7] px-4 py-3 text-sm font-semibold text-[var(--danger)]"
          role="alert"
        >
          {analysisError}
        </div>
      ) : null}

      {!focusMode && saveConflict ? (
        <div
          className="mb-4 flex flex-col gap-3 rounded-xl border border-[#e1a7a7] bg-[#fff7f7] px-4 py-3 text-sm text-[#7b2828] md:flex-row md:items-center md:justify-between"
          role="alert"
        >
          <div>
            <p className="font-bold">동시 편집 충돌을 감지했습니다.</p>
            <p className="mt-1 leading-6">
              서버 revision {saveConflict.currentRevision}이 먼저 저장되었습니다. 이
              브라우저의 내용은 임시 복구본에 보관되어 자동으로 덮어쓰지 않습니다.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              className="inline-flex h-9 items-center justify-center rounded-md border border-[#d8a1a1] bg-white px-3 text-sm font-semibold"
              disabled={busy !== null}
              onClick={() => void loadServerVersionAfterConflict()}
              type="button"
            >
              서버 버전 불러오기
            </button>
            <button
              className="inline-flex h-9 items-center justify-center rounded-md bg-[#8d3030] px-3 text-sm font-semibold text-white"
              disabled={busy !== null}
              onClick={keepLocalDraftAfterConflict}
              type="button"
            >
              내 내용을 새 버전으로 저장
            </button>
          </div>
        </div>
      ) : null}

      {!focusMode && draftBackup ? (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-[#f0c56b] bg-[#fff8e8] px-4 py-3 text-sm text-[#6f4a16] md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-bold">임시 백업된 원고가 있습니다.</p>
            <p className="mt-1 leading-6">
              {formatSavedAt(draftBackup.savedAt)}에 저장하지 못한 내용을 복원할 수 있습니다.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              className="inline-flex h-9 items-center justify-center rounded-md bg-[#7a4b12] px-3 text-sm font-semibold text-white"
              onClick={restoreDraftBackup}
              type="button"
            >
              복원
            </button>
            <button
              className="inline-flex h-9 items-center justify-center rounded-md border border-[#e7c678] bg-white px-3 text-sm font-semibold text-[#6f4a16]"
              onClick={dismissDraftBackup}
              type="button"
            >
              삭제
            </button>
          </div>
        </div>
      ) : null}

      {!WRITE_REDESIGN && layoutMode === "drawer" && companionPanel ? (
        <div
          aria-label={`${companionLabels[companionView]} 보조창`}
          className="writing-companion-drawer mb-3"
          id="writing-companion-drawer"
          role="region"
        >
          {companionPanel}
        </div>
      ) : null}

      {WRITE_REDESIGN ? (
        <div
          className={clsx(
            "flex flex-col xl:flex-row xl:items-stretch",
            focusMode ? "gap-0" : "gap-3 xl:gap-1",
          )}
          ref={splitRef}
        >
          <div className="min-w-0 flex-1">{redesignEditorPanel}</div>

          {!focusMode && companionPanel ? (
            <>
              {/* 분할 핸들도 도크와 함께 폭이 접힌다 */}
              <div
                className={clsx(
                  "hidden overflow-hidden xl:flex xl:self-stretch",
                  layoutMotionReady
                    ? "transition-[width] duration-300 ease-in-out"
                    : "transition-none",
                  dockOpen ? "w-3" : "w-0",
                )}
              >
                {splitHandle}
              </div>
              {/* 도크: 넓은 화면에선 우측 고정(닫힐 때 서랍처럼 폭이 접힘),
                  임계폭(xl) 아래에선 본문을 밀지 않고 오버레이(슬라이드 인/아웃) */}
              <div
                className={clsx(
                  "min-w-0",
                  layoutMotionReady
                    ? "transition-[flex-basis,min-width,transform,opacity] duration-300 ease-in-out"
                    : "transition-none",
                  "max-xl:fixed max-xl:bottom-6 max-xl:right-3 max-xl:top-20 max-xl:z-40 max-xl:flex max-xl:w-[min(380px,calc(100vw-2.5rem))] max-xl:flex-col max-xl:gap-2",
                  "xl:sticky xl:top-4 xl:self-start xl:overflow-hidden",
                  dockOpen
                    ? "xl:min-w-[300px]"
                    : "max-xl:pointer-events-none max-xl:translate-x-[calc(100%+1.5rem)] max-xl:opacity-0 xl:min-w-0",
                )}
                style={dockOpen ? companionStyle : { flex: "0 0 0%" }}
              >
                <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-[#d9e7e4] px-2.5 py-1 text-[11px] font-bold text-[#133f42] shadow-sm xl:hidden">
                  오버레이 — 본문 폭 보호
                </span>
                <div className="max-xl:min-h-0 max-xl:flex-1 max-xl:overflow-hidden max-xl:rounded-2xl max-xl:shadow-2xl xl:h-full xl:min-w-[300px]">
                  {companionPanel}
                </div>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <div
          className={clsx(
            "flex flex-col gap-3 md:gap-1",
            hasDockedCompanion && "md:flex-row md:items-stretch",
          )}
          ref={splitRef}
        >
          {layoutMode === "splitLeft" && companionPanel ? (
            <div
              className="min-w-0 md:sticky md:top-4 md:self-start md:min-w-[280px]"
              style={companionStyle}
            >
              {companionPanel}
            </div>
          ) : null}

          {layoutMode === "splitLeft" ? splitHandle : null}

          <div className="min-w-0 flex-1" style={editorStyle}>
            {editorPanel}
          </div>

          {layoutMode === "splitRight" ? splitHandle : null}

          {layoutMode === "splitRight" && companionPanel ? (
            <div
              className="min-w-0 md:sticky md:top-4 md:self-start md:min-w-[280px]"
              style={companionStyle}
            >
              {companionPanel}
            </div>
          ) : null}
        </div>
      )}
      </div>
    </VoiceMicProvider>
  );
}

function SplitHandle({
  dragging,
  onKeyDown,
  onPointerCancel,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  value,
}: {
  dragging: boolean;
  onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  value: number;
}) {
  return (
    <div
      aria-label="분할 창 크기 조절"
      aria-orientation="vertical"
      aria-valuemax={56}
      aria-valuemin={24}
      aria-valuenow={Math.round(value)}
      className={clsx(
        "group hidden w-3 shrink-0 touch-none select-none cursor-col-resize items-center justify-center rounded-full transition md:flex",
        dragging ? "bg-[var(--panel-soft)]" : "hover:bg-[var(--panel-soft)]",
      )}
      onKeyDown={onKeyDown}
      onLostPointerCapture={onPointerCancel}
      onPointerCancel={onPointerCancel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      role="separator"
      tabIndex={0}
      title="드래그해서 자료 창과 원고 창의 폭을 조절"
    >
      <span
        className={clsx(
          "h-20 w-1.5 rounded-full transition",
          dragging ? "bg-[var(--accent)]" : "bg-[var(--line)] group-hover:bg-[var(--accent)]",
        )}
      />
    </div>
  );
}

function CompanionPanel({
  busy,
  chapterLoadError,
  characterCount,
  companionView,
  dirty,
  draft,
  getFullEditorText,
  getSelectedEditorText,
  imageReference,
  layout,
  lastSavedAt,
  loadingManuscriptId,
  manuscripts,
  onCreateChapter,
  onClose,
  onDock,
  onImageReferenceChange,
  onImportWord,
  onInsertVoiceText,
  onMemoChange,
  onOpenDrawer,
  onRestoreVersion,
  onSelectChapter,
  onSettingsChange,
  onViewChange,
  paragraphCount,
  projectId,
  selectedId,
  selectedManuscript,
  settings,
  variant = "legacy",
}: {
  busy: BusyState;
  chapterLoadError: string | null;
  characterCount: number;
  companionView: CompanionView;
  dirty: boolean;
  draft: Draft;
  getFullEditorText: () => string;
  getSelectedEditorText: () => string;
  imageReference: ImageReference;
  layout: "drawer" | "side";
  lastSavedAt: string | null;
  loadingManuscriptId: string | null;
  manuscripts: WritingManuscriptSummary[];
  onCreateChapter: () => void;
  onClose: () => void;
  onDock: () => void;
  onImageReferenceChange: (reference: ImageReference) => void;
  onImportWord: () => void;
  onInsertVoiceText: (text: string) => void;
  onMemoChange: (memo: string) => void;
  onOpenDrawer: () => void;
  onRestoreVersion: (version: {
    id: string;
    revision: number;
  }) => Promise<string | null>;
  onSelectChapter: (manuscriptId: string) => Promise<void>;
  onSettingsChange: (settings: EditorSettings) => void;
  onViewChange: (view: CompanionView) => void;
  paragraphCount: number;
  projectId: string;
  selectedId: string | null;
  selectedManuscript: WritingManuscriptSummary | null;
  settings: EditorSettings;
  variant?: "legacy" | "dock";
}) {
  return (
    <aside
      className={clsx(
        "flex flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-sm",
        layout === "drawer"
          ? "h-[42vh] min-h-[20rem] max-h-[34rem]"
          : variant === "dock"
            ? "h-full min-h-0 xl:h-[calc(100vh-2rem)]"
            : "h-full min-h-[720px] md:h-[calc(100vh-2rem)] md:min-h-0",
      )}
    >
      <div className="shrink-0 border-b border-[var(--line)] p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{companionLabels[companionView]}</h2>
          <div className="flex shrink-0 items-center gap-1">
            {variant === "dock" ? (
              <button
                aria-label={settings.showWritingStats ? "집필 통계 숨기기" : "집필 통계 표시"}
                aria-pressed={settings.showWritingStats}
                className={clsx(
                  "inline-flex h-8 w-8 items-center justify-center rounded-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
                  settings.showWritingStats
                    ? "bg-[var(--panel-soft)] text-[var(--accent-strong)]"
                    : "text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--foreground)]",
                )}
                onClick={() =>
                  onSettingsChange({
                    ...settings,
                    showWritingStats: !settings.showWritingStats,
                  })
                }
                title={settings.showWritingStats ? "집필 통계 숨기기" : "집필 통계 표시"}
                type="button"
              >
                <BarChart3 aria-hidden="true" className="h-4 w-4" />
              </button>
            ) : null}
            {variant === "dock" ? null : layout === "drawer" ? (
              <button
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-bold text-[var(--accent)] transition hover:bg-[var(--panel-soft)]"
                onClick={onDock}
                title="왼쪽에 항상 표시"
                type="button"
              >
                <Pin aria-hidden="true" className="h-3.5 w-3.5" />
                항상 표시
              </button>
            ) : (
              <button
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-bold text-[var(--accent)] transition hover:bg-[var(--panel-soft)]"
                onClick={onOpenDrawer}
                title="위에서 열기"
                type="button"
              >
                <PanelTopOpen aria-hidden="true" className="h-3.5 w-3.5" />
                위에서 열기
              </button>
            )}
            <button
              aria-label={
                variant === "dock"
                  ? "도크 닫기 (몰입 집필로 전환)"
                  : `${companionLabels[companionView]} ${layout === "drawer" ? "접기" : "닫기"}`
              }
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--muted)] transition hover:bg-[var(--panel-soft)] hover:text-[var(--foreground)]"
              onClick={onClose}
              title={layout === "drawer" ? "접기" : "닫기"}
              type="button"
            >
              {layout === "drawer" ? (
                <ChevronUp aria-hidden="true" className="h-4 w-4" />
              ) : (
                <X aria-hidden="true" className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
        {variant === "dock" && settings.showWritingStats ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-semibold text-[var(--muted)]">
            {settings.showCharacterCount ? (
              <span>
                <b className="font-bold text-[var(--foreground)]">
                  {formatNumber(characterCount)}
                </b>{" "}
                자
              </span>
            ) : null}
            <span>
              <b className="font-bold text-[var(--foreground)]">
                {formatNumber(paragraphCount)}
              </b>{" "}
              문단
            </span>
          </div>
        ) : null}
        <CompanionTabs
          activeView={companionView}
          compact={layout === "drawer"}
          onViewChange={onViewChange}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {companionView === "chapters" ? (
          <ChapterReferencePanel
            busy={busy}
            error={chapterLoadError}
            loadingManuscriptId={loadingManuscriptId}
            chapters={manuscripts}
            onCreateChapter={onCreateChapter}
            onImportWord={onImportWord}
            onSelectChapter={onSelectChapter}
            selectedId={selectedId}
          />
        ) : companionView === "image" ? (
          <ImageReferencePanel
            reference={imageReference}
            onChange={onImageReferenceChange}
          />
        ) : companionView === "analysis" ||
          companionView === "insight" ||
          companionView === "assistant" ? (
          <WritingAssistantPanel text={draft.body} />
        ) : companionView === "settings" ? (
          <EditorSettingsPanel onChange={onSettingsChange} settings={settings} />
        ) : companionView === "history" ? (
          <VersionHistoryPanel
            busy={busy}
            currentRevision={draft.revision}
            key={draft.manuscriptId ?? "unsaved"}
            manuscriptId={draft.manuscriptId}
            onRestore={onRestoreVersion}
            projectId={projectId}
          />
        ) : companionView === "voice" ? (
          <VoiceDraftPanel
            disabled={busy !== null}
            onInsert={onInsertVoiceText}
          />
        ) : companionView === "reader" ? (
          <TextToSpeechControls
            getFullText={getFullEditorText}
            getSelectedText={getSelectedEditorText}
          />
        ) : (
          <ChapterMemoPanel
            characterCount={characterCount}
            dirty={dirty}
            draft={draft}
            lastSavedAt={lastSavedAt}
            manuscriptCount={manuscripts.length}
            onMemoChange={onMemoChange}
            paragraphCount={paragraphCount}
            selectedManuscript={selectedManuscript}
          />
        )}
      </div>
    </aside>
  );
}

function CompanionTabs({
  activeView,
  compact = false,
  onViewChange,
}: {
  activeView: CompanionView;
  compact?: boolean;
  onViewChange: (view: CompanionView) => void;
}) {
  const groups: Array<{
    label: string;
    views: Array<{ label: string; value: CompanionView }>;
  }> = [
    {
      label: "",
      views: [
        { label: "메모", value: "memo" },
        { label: "문장 점검", value: "assistant" },
        { label: "저장", value: "history" },
        { label: "설정", value: "settings" },
      ],
    },
    ...(FOCUS_MVP
      ? []
      : [
          {
            label: "도구",
            views: [
              { label: "이미지 참고", value: "image" as const },
              { label: "음성 입력", value: "voice" as const },
              { label: "읽어주기", value: "reader" as const },
            ],
          },
        ]),
  ];
  const visibleGroups = FOCUS_MVP
    ? groups
        .map((group) => ({
          ...group,
          views: group.views.filter((view) =>
            focusMvpCompanionViews.has(view.value),
          ),
        }))
        .filter((group) => group.views.length > 0)
    : groups;

  if (compact) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {visibleGroups.map((group) => (
          <div
            className="flex flex-wrap items-center gap-1.5"
            key={group.label || "primary"}
          >
            {group.label ? (
              <span className="mr-0.5 text-[11px] font-bold text-[var(--muted)]">
                {group.label}
              </span>
            ) : null}
            {group.views.map((tab) => (
              <button
                aria-pressed={activeView === tab.value}
                className={clsx(
                  "shrink-0 rounded px-2.5 py-1.5 text-sm font-semibold transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--panel-soft)]",
                  activeView === tab.value
                    ? "cursor-default bg-[var(--panel-soft)] text-[var(--accent-strong)] shadow-sm"
                    : "cursor-pointer text-[var(--muted)] hover:bg-[var(--panel-soft)] hover:text-[var(--accent-strong)] hover:shadow-sm",
                )}
                key={tab.value}
                onClick={() => onViewChange(tab.value)}
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-3">
      {visibleGroups.map((group) => (
        <div key={group.label || "primary"}>
          {group.label ? (
            <p className="mb-1.5 text-[11px] font-bold text-[var(--muted)]">
              {group.label}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1 rounded-md bg-[var(--panel-soft)] p-1 text-sm font-semibold">
            {group.views.map((tab) => (
              <button
                aria-pressed={activeView === tab.value}
                className={clsx(
                  "shrink-0 rounded px-3 py-2 transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--panel-soft)]",
                  activeView === tab.value
                    ? "cursor-default bg-[var(--panel)] text-[var(--accent-strong)] shadow-sm"
                    : "cursor-pointer text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--accent-strong)] hover:shadow-sm",
                )}
                key={tab.value}
                onClick={() => onViewChange(tab.value)}
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ImageReferencePanel({
  onChange,
  reference,
}: {
  onChange: (reference: ImageReference) => void;
  reference: ImageReference;
}) {
  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => {
      onChange({
        ...reference,
        url: typeof reader.result === "string" ? reader.result : reference.url,
      });
    });
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  return (
    <div className="space-y-4">
      <label className="block space-y-2">
        <span className="text-sm font-bold">이미지 URL</span>
        <input
          className="field-input"
          onChange={(event) => onChange({ ...reference, url: event.target.value })}
          placeholder="https://..."
          value={reference.url.startsWith("data:") ? "" : reference.url}
        />
      </label>

      <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white px-3 text-sm font-semibold transition hover:border-[#9aa6a0]">
        <Upload aria-hidden="true" className="h-4 w-4" />
        로컬 이미지 불러오기
        <input
          accept="image/*"
          className="sr-only"
          onChange={handleFileChange}
          type="file"
        />
      </label>

      {reference.url ? (
        <figure className="overflow-hidden rounded-xl border border-[var(--line)] bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt="원고 참고 이미지"
            className="max-h-[460px] w-full object-contain"
            src={reference.url}
          />
          <figcaption className="border-t border-[var(--line)] p-3">
            <textarea
              className="field-textarea min-h-24"
              onChange={(event) => onChange({ ...reference, memo: event.target.value })}
              placeholder="이미지를 보며 떠오른 장면, 색감, 분위기 메모"
              value={reference.memo}
            />
          </figcaption>
        </figure>
      ) : (
        <div className="rounded-lg border border-dashed border-[#cbd4cf] bg-white p-8 text-center text-sm leading-6 text-[var(--muted)]">
          <p className="font-semibold text-[var(--foreground)]">아직 참고 이미지가 없습니다.</p>
          <p className="mt-1">
            장면 분위기, 인물 콘셉트, 장소 자료를 원고 옆에서 참고할 수 있습니다.
          </p>
        </div>
      )}

      {reference.url || reference.memo ? (
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#e2b9b9] bg-white px-3 text-sm font-semibold text-[var(--danger)] hover:bg-[#fff5f5]"
          onClick={() => onChange({ memo: "", url: "" })}
          type="button"
        >
          <X aria-hidden="true" className="h-4 w-4" />
          이미지 비우기
        </button>
      ) : null}
    </div>
  );
}

function ChapterReferencePanel({
  busy,
  chapters,
  error,
  loadingManuscriptId,
  onCreateChapter,
  onImportWord,
  onSelectChapter,
  selectedId,
}: {
  busy: BusyState;
  chapters: WritingManuscriptSummary[];
  error: string | null;
  loadingManuscriptId: string | null;
  onCreateChapter: () => void;
  onImportWord: () => void;
  onSelectChapter: (manuscriptId: string) => Promise<void>;
  selectedId: string | null;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white text-sm font-semibold transition hover:border-[#9aa6a0]"
          disabled={busy !== null}
          onClick={onCreateChapter}
          type="button"
        >
          <FilePlus2 aria-hidden="true" className="h-4 w-4" />
          새 챕터
        </button>
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white text-sm font-semibold transition hover:border-[#9aa6a0]"
          disabled={busy !== null}
          onClick={onImportWord}
          type="button"
        >
          <FileUp aria-hidden="true" className="h-4 w-4" />
          Word
        </button>
      </div>
      {error ? (
        <div className="rounded-lg border border-[#efcaca] bg-[#fff7f7] px-3 py-2 text-xs font-semibold text-[var(--danger)]">
          {error}
        </div>
      ) : null}
      {chapters.map((chapter) => (
        <button
          className={clsx(
            "relative w-full rounded-lg border px-3 py-3 pr-10 text-left transition",
            chapter.id === selectedId
              ? "border-[#9cc2bc] bg-[#eef7f4]"
              : "border-[var(--line)] bg-white hover:border-[#b7c5bf]",
          )}
          disabled={busy !== null}
          aria-busy={chapter.id === loadingManuscriptId}
          key={chapter.id}
          onClick={() => {
            void onSelectChapter(chapter.id);
          }}
          type="button"
        >
          <span className="block text-xs font-bold text-[var(--accent)]">
            {chapter.chapterNumber}장
          </span>
          <span className="mt-1 block truncate text-sm font-semibold">
            {chapter.title}
          </span>
          <span className="mt-1 block text-xs text-[var(--muted)]">
            {formatNumber(chapter.characterCount)}자
          </span>
          {chapter.id === loadingManuscriptId ? (
            <span
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--accent)]"
              role="status"
            >
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
              <span className="sr-only">챕터 불러오는 중</span>
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

function CommandMenuButton({
  children,
  label,
  menu,
  onToggle,
  openMenu,
  tone = "default",
}: {
  children: ReactNode;
  label: string;
  menu: Exclude<CommandMenu, null>;
  onToggle: (menu: CommandMenu) => void;
  openMenu: CommandMenu;
  tone?: "default" | "cost";
}) {
  const open = openMenu === menu;

  return (
    <div className="relative">
      <button
        className={clsx(
          "inline-flex h-10 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold transition",
          tone === "cost"
            ? "border border-[#f0c56b] bg-[#fff6df] text-[#7a4b12] hover:bg-[#ffe9a8]"
            : "border border-[var(--line)] bg-white text-[#25302b] hover:border-[#9aa6a0]",
        )}
        onClick={() => onToggle(open ? null : menu)}
        type="button"
      >
        {tone === "cost" ? <AlertTriangle aria-hidden="true" className="h-4 w-4" /> : null}
        {label}
        <ChevronDown
          aria-hidden="true"
          className={clsx("h-4 w-4 transition", open && "rotate-180")}
        />
      </button>
      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-[var(--line)] bg-white p-2 shadow-xl">
          {children}
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({
  active = false,
  children,
  cost = false,
  danger = false,
  description,
  disabled = false,
  icon,
  onClick,
}: {
  active?: boolean;
  children: ReactNode;
  cost?: boolean;
  danger?: boolean;
  description?: string;
  disabled?: boolean;
  icon?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      className={clsx(
        "flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45",
        active && "bg-[#eef7f4] text-[var(--accent-strong)]",
        cost
          ? "border border-[#f0c56b]/60 bg-[#fff6df] text-[#7a4b12] hover:bg-[#ffe9a8]"
          : danger
            ? "text-[var(--danger)] hover:bg-[#fff5f5]"
            : "text-[#34413b] hover:bg-[#f4f7f5]",
      )}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate">{children}</span>
          {cost ? (
            <span className="shrink-0 rounded-full bg-white/75 px-1.5 py-0.5 text-[10px] font-bold">
              AI 분석 비용
            </span>
          ) : null}
        </span>
        {description ? (
          <span className="mt-1 block text-xs font-medium leading-5 opacity-80">
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function MenuDivider() {
  return <div className="my-2 h-px bg-[var(--line)]" />;
}

// 열려 있는 동안 바깥 클릭·Esc로 닫히는 드롭다운 컨테이너 ref.
function useDismissable(open: boolean, onClose: () => void) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        onCloseRef.current();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return containerRef;
}

function ChapterDropdown({
  busy,
  chapters,
  currentChapterNumber,
  currentTitle,
  loadingManuscriptId,
  onCreateChapter,
  onImportWord,
  onSelectChapter,
  selectedId,
}: {
  busy: BusyState;
  chapters: WritingManuscriptSummary[];
  currentChapterNumber: number;
  currentTitle: string;
  loadingManuscriptId: string | null;
  onCreateChapter: () => void;
  onImportWord: () => void;
  onSelectChapter: (manuscriptId: string) => Promise<void>;
  selectedId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useDismissable(open, () => setOpen(false));

  return (
    <div className="relative min-w-0" ref={containerRef}>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        className={clsx(
          "flex min-w-0 max-w-[360px] items-center gap-2 rounded-lg px-2.5 py-2 text-left transition",
          open ? "bg-[var(--panel-soft)]" : "hover:bg-[var(--panel-soft)]",
        )}
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <span className="shrink-0 rounded-md bg-[#d9e7e4] px-1.5 py-0.5 text-xs font-bold text-[#133f42]">
          {currentChapterNumber}장
        </span>
        <span className="min-w-0 truncate text-sm font-bold text-[#1d2320]">
          {currentTitle || "새 챕터"}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={clsx(
            "h-4 w-4 shrink-0 text-[var(--muted)] transition",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div
          className="absolute left-0 top-full z-40 mt-2 max-h-[26rem] w-80 overflow-auto rounded-xl border border-[var(--line)] bg-white p-1.5 shadow-xl"
          role="menu"
        >
          <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
            챕터
          </p>
          {chapters.map((chapter) => (
            <button
              className={clsx(
                "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-50",
                chapter.id === selectedId
                  ? "bg-[#eef7f4] font-bold text-[var(--accent-strong)]"
                  : "font-semibold text-[#34413b] hover:bg-[var(--panel-soft)]",
              )}
              disabled={busy !== null}
              key={chapter.id}
              onClick={() => {
                setOpen(false);
                void onSelectChapter(chapter.id);
              }}
              role="menuitem"
              type="button"
            >
              <Check
                aria-hidden="true"
                className={clsx(
                  "h-4 w-4 shrink-0",
                  chapter.id === selectedId
                    ? "text-[var(--accent)]"
                    : "opacity-0",
                )}
              />
              <span className="min-w-0 flex-1 truncate">
                {chapter.chapterNumber}장 · {chapter.title}
              </span>
              {chapter.id === loadingManuscriptId ? (
                <LoaderCircle
                  aria-hidden="true"
                  className="h-4 w-4 shrink-0 animate-spin text-[var(--accent)]"
                />
              ) : (
                <span className="shrink-0 text-xs font-medium text-[var(--muted)]">
                  {formatNumber(chapter.characterCount)}자
                </span>
              )}
            </button>
          ))}
          {chapters.length === 0 ? (
            <p className="px-3 py-2 text-sm text-[var(--muted)]">
              아직 챕터가 없습니다.
            </p>
          ) : null}
          <MenuDivider />
          <button
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-bold text-[var(--accent-strong)] transition hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy !== null}
            onClick={() => {
              setOpen(false);
              onCreateChapter();
            }}
            role="menuitem"
            type="button"
          >
            <FilePlus2 aria-hidden="true" className="h-4 w-4 shrink-0" />
            새 챕터 만들기
          </button>
          <button
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-[#34413b] transition hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy !== null}
            onClick={() => {
              setOpen(false);
              onImportWord();
            }}
            role="menuitem"
            type="button"
          >
            <FileUp aria-hidden="true" className="h-4 w-4 shrink-0" />
            Word 가져오기
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ModeSwitch({
  compact = false,
  focusActive = false,
  mode,
  onChange,
  onFocusMode,
}: {
  compact?: boolean;
  focusActive?: boolean;
  mode: WorkspaceMode;
  onChange: (mode: WorkspaceMode) => void;
  onFocusMode: () => void;
}) {
  const options: Array<{
    label: string;
    shortLabel: string;
    value: WorkspaceMode | "focus";
  }> = [
    { label: "도구", shortLabel: "도구", value: "tools" },
    { label: "몰입 집필", shortLabel: "몰입", value: "immersive" },
    { label: "포커스 모드", shortLabel: "포커스", value: "focus" },
  ];

  return (
    <div className="inline-flex items-center gap-0.5 rounded-full border border-[var(--line)] bg-[var(--panel-soft)] p-1">
      {options.map((option) => {
        const active =
          option.value === "focus"
            ? focusActive
            : !focusActive && mode === option.value;

        return (
          <button
            aria-pressed={active}
            className={clsx(
              "rounded-full px-3 py-1.5 text-xs font-bold transition",
              active
                ? "bg-[#d9e7e4] text-[#133f42]"
                : "text-[var(--muted)] hover:text-[#25302b]",
            )}
            key={option.value}
            onClick={() => {
              if (option.value === "focus") {
                onFocusMode();
                return;
              }

              onChange(option.value);
            }}
            title={
              option.value === "focus"
                ? "포커스 모드 (Esc로 종료)"
                : `${option.label} (Ctrl+K로 전환)`
            }
            type="button"
          >
            {compact ? option.shortLabel : option.label}
          </button>
        );
      })}
    </div>
  );
}

function WorkspaceMoreMenu({
  busy,
  onAnalyzeChapter,
  onAnalyzeProject,
  onImportWord,
  onOpenReport,
  onSave,
}: {
  busy: BusyState;
  onAnalyzeChapter: () => void;
  onAnalyzeProject: () => void;
  onImportWord: () => void;
  onOpenReport: () => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useDismissable(open, () => setOpen(false));

  function runAndClose(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="더보기"
        className={clsx(
          "inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--panel-soft)] hover:text-[var(--foreground)]",
          open && "bg-[var(--panel-soft)] text-[var(--foreground)]",
        )}
        onClick={() => setOpen((current) => !current)}
        title="더보기"
        type="button"
      >
        <MoreHorizontal aria-hidden="true" className="h-5 w-5" />
      </button>

      {open ? (
        <div
          className="absolute right-0 top-full z-40 mt-2 w-72 rounded-xl border border-[var(--line)] bg-white p-2 shadow-xl"
          role="menu"
        >
          <MenuItem
            cost
            description="저장 후 현재 챕터를 AI로 분석합니다."
            disabled={busy !== null}
            icon={<Sparkles aria-hidden="true" className="h-4 w-4" />}
            onClick={() => runAndClose(onAnalyzeChapter)}
          >
            현재 챕터 분석
          </MenuItem>
          <MenuItem
            cost
            description="전체 챕터를 AI로 분석하므로 비용이 더 들 수 있습니다."
            disabled={busy !== null}
            icon={<BarChart3 aria-hidden="true" className="h-4 w-4" />}
            onClick={() => runAndClose(onAnalyzeProject)}
          >
            전체 프로젝트 분석
          </MenuItem>
          <MenuItem onClick={() => runAndClose(onOpenReport)}>
            최신 리포트 보기
          </MenuItem>
          <MenuDivider />
          <MenuItem
            disabled={busy !== null}
            icon={<FileUp aria-hidden="true" className="h-4 w-4" />}
            onClick={() => runAndClose(onImportWord)}
          >
            Word 가져오기
          </MenuItem>
          <MenuItem
            disabled={busy !== null}
            icon={<Save aria-hidden="true" className="h-4 w-4" />}
            onClick={() => runAndClose(onSave)}
          >
            지금 저장
          </MenuItem>
        </div>
      ) : null}
    </div>
  );
}

function ChapterMemoPanel({
  characterCount,
  dirty,
  draft,
  lastSavedAt,
  manuscriptCount,
  onMemoChange,
  paragraphCount,
  selectedManuscript,
}: {
  characterCount: number;
  dirty: boolean;
  draft: Draft;
  lastSavedAt: string | null;
  manuscriptCount: number;
  onMemoChange: (memo: string) => void;
  paragraphCount: number;
  selectedManuscript: WritingManuscriptSummary | null;
}) {
  return (
    <div className="space-y-3">
      <section
        aria-label="작업 상태"
        className="rounded-lg border border-[var(--line)] bg-[#f7f9f7] px-3 py-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-[var(--muted)]">
          <p className="flex flex-wrap items-center gap-1.5">
            <span>
              <b className="font-bold text-[var(--foreground)]">
                {formatNumber(characterCount)}
              </b>
              자
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <b className="font-bold text-[var(--foreground)]">
                {formatNumber(paragraphCount)}
              </b>
              문단
            </span>
            <span aria-hidden="true">·</span>
            <span>총 {formatNumber(manuscriptCount)}챕터</span>
          </p>
          <span
            className={clsx(
              "rounded-full px-2 py-1 text-[11px] font-bold",
              dirty
                ? "bg-[#fff1d6] text-[#8a5b13]"
                : "bg-[#d9e7e4] text-[#133f42]",
            )}
          >
            {dirty ? "수정 중" : "저장됨"}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] text-[var(--muted)]">
          {lastSavedAt
            ? `마지막 저장 ${formatSavedAt(lastSavedAt)}`
            : selectedManuscript
              ? `마지막 저장 ${formatSavedAt(selectedManuscript.updatedAt)}`
              : "새 챕터"}
        </p>
      </section>

      <section className="rounded-lg border border-[var(--line)] bg-[#f7f9f7] p-4">
        <h2 className="font-bold">챕터 메모</h2>
        <textarea
          className="mt-3 min-h-36 w-full rounded-md border border-[var(--line)] bg-white p-3 text-sm leading-6 outline-none focus:border-[var(--accent)]"
          onChange={(event) => onMemoChange(event.target.value)}
          value={draft.memo}
        />
      </section>
    </div>
  );
}

function makeDraft(
  manuscript: WritingManuscriptDetail | null,
  nextChapterNumber: number,
): Draft {
  const contentHtml = manuscript?.contentHtml ?? plainTextToHtml(manuscript?.body ?? "");
  const contentJson = manuscript?.contentJson ?? "";

  return {
    body: manuscript?.body ?? "",
    chapterNumber: manuscript?.chapterNumber ?? nextChapterNumber,
    contentHtml,
    contentJson,
    manuscriptId: manuscript?.id ?? null,
    memo: manuscript?.memo ?? "",
    revision: manuscript?.revision ?? null,
    title: manuscript?.title ?? `${nextChapterNumber}장 초안`,
  };
}

function makeDraftBackupKey(projectId: string, manuscriptId: string | null) {
  return `editory:write-draft-backup:${projectId}:${manuscriptId ?? "new"}`;
}

function isSessionExpiredSaveError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  const digest =
    "digest" in error && typeof error.digest === "string" ? error.digest : "";

  return (
    error.message === SESSION_EXPIRED_SAVE_MESSAGE ||
    error.message.includes("redirect:/login") ||
    (digest.includes("NEXT_REDIRECT") && digest.includes("/login"))
  );
}

function makeEditorSeed(draft: Draft): EditorSeed {
  return {
    content: getInitialEditorContent(draft),
    key: draft.manuscriptId ?? "new",
  };
}

function getInitialEditorContent(draft: Draft): JSONContent | string {
  if (draft.contentJson) {
    try {
      return JSON.parse(draft.contentJson) as JSONContent;
    } catch {
      return draft.contentHtml;
    }
  }

  return draft.contentHtml;
}

function makeEditorSnapshot(editor: Editor): RichEditorSnapshot {
  return {
    body: editor.getText(),
    contentHtml: editor.getHTML(),
    contentJson: JSON.stringify(editor.getJSON()),
  };
}

function plainTextToTiptapContent(value: string): JSONContent[] {
  const paragraphs = value
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return [{ type: "paragraph" }];
  }

  return paragraphs.map((paragraph) => ({
    type: "paragraph",
    content: [{ type: "text", text: paragraph }],
  }));
}

function appendPlainTextBlock(current: string, next: string) {
  const currentText = current.trim();
  const nextText = next.trim();

  if (!currentText) {
    return nextText;
  }

  return `${currentText}\n\n${nextText}`;
}

function plainTextToHtml(value: string) {
  const paragraphs = value
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) {
    return "<p></p>";
  }

  return paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("");
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const versionKindLabels: Record<string, string> = {
  auto: "자동 저장",
  create: "생성",
  legacy_baseline: "이전 기록",
  legacy_catchup: "자동 저장",
  manual: "저장",
  undelete: "삭제 복구",
  version_restore: "복원",
};

// "저장 파일" 섹션에 들어가는 종류 — 나머지는 "임시 저장" 섹션.
const autoVersionKinds = new Set(["auto", "legacy_catchup"]);

function VersionHistoryPanel({
  busy,
  currentRevision,
  manuscriptId,
  onRestore,
  projectId,
}: {
  busy: BusyState;
  currentRevision: number | null;
  manuscriptId: string | null;
  onRestore: (version: {
    id: string;
    revision: number;
  }) => Promise<string | null>;
  projectId: string;
}) {
  const [versions, setVersions] = useState<WritingManuscriptVersionSummary[]>(
    [],
  );
  // 부모가 원고 ID를 key로 넘겨 원고가 바뀌면 패널 상태가 통째로 초기화된다.
  const [loading, setLoading] = useState(() => Boolean(manuscriptId));
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    if (!manuscriptId) {
      return;
    }

    let cancelled = false;

    // 자동 저장이 리비전을 올릴 때마다 다시 불러오되, 연속 저장 중에는 잠시 모아서 요청한다.
    const timer = window.setTimeout(() => {
      listWritingManuscriptVersions({ manuscriptId, projectId })
        .then((result) => {
          if (cancelled) {
            return;
          }

          if (!result.ok) {
            setError(SESSION_EXPIRED_SAVE_MESSAGE);
            return;
          }

          setError(null);
          setVersions(result.versions);
        })
        .catch(() => {
          if (!cancelled) {
            setError("버전 기록을 불러오지 못했습니다. 연결 상태를 확인해 주세요.");
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
          }
        });
    }, 800);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentRevision, manuscriptId, projectId, reloadToken]);

  async function handleRestoreClick(version: WritingManuscriptVersionSummary) {
    setRestoringId(version.id);
    setError(null);

    const message = await onRestore({
      id: version.id,
      revision: version.revision,
    });

    setRestoringId(null);

    if (message) {
      setError(message);
    }
  }

  async function handleDeleteClick(version: WritingManuscriptVersionSummary) {
    if (!window.confirm("이 저장 파일을 삭제할까요? 삭제한 파일은 복원할 수 없습니다.")) {
      return;
    }

    setDeletingId(version.id);
    setError(null);

    try {
      const result = await deleteWritingManuscriptVersion({
        manuscriptId,
        projectId,
        versionId: version.id,
      });

      if (!result.ok) {
        setError(
          result.error === "current-version"
            ? "현재 버전은 삭제할 수 없습니다."
            : result.error === "session-expired"
              ? SESSION_EXPIRED_SAVE_MESSAGE
              : "저장 파일을 삭제하지 못했습니다. 목록을 새로고침해 주세요.",
        );
        return;
      }

      setVersions((current) => current.filter((item) => item.id !== version.id));
    } catch {
      setError("저장 파일을 삭제하지 못했습니다. 연결 상태를 확인해 주세요.");
    } finally {
      setDeletingId(null);
    }
  }

  if (!manuscriptId) {
    return (
      <p className="text-sm leading-6 text-[var(--muted)]">
        원고를 처음 저장하면 버전 기록이 쌓이기 시작합니다.
      </p>
    );
  }

  const sections = [
    {
      empty: "아직 자동 저장 기록이 없습니다.",
      items: versions.filter(
        (version) => autoVersionKinds.has(version.kind),
      ),
      scrollable: false,
      title: "자동 저장",
    },
    {
      empty: "저장 버튼이나 Ctrl+S로 저장하면 여기에 보관됩니다.",
      items: versions.filter((version) => !autoVersionKinds.has(version.kind)),
      scrollable: true,
      title: "저장 파일",
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs leading-5 text-[var(--muted)]">
        복원해도 현재 내용은 기록에 남아 언제든 되돌릴 수 있습니다.
      </p>

      {error ? (
        <div
          className="rounded-xl border border-[#efcaca] bg-[#fff7f7] px-3 py-2 text-xs font-semibold leading-5 text-[var(--danger)]"
          role="alert"
        >
          {error}
          <button
            className="ml-2 font-bold underline underline-offset-2"
            onClick={() => setReloadToken((token) => token + 1)}
            type="button"
          >
            다시 시도
          </button>
        </div>
      ) : null}

      {loading && versions.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">버전 기록을 불러오는 중…</p>
      ) : (
        sections.map((section) => {
          const collapsed = collapsedSections[section.title] ?? false;

          return (
            <section key={section.title}>
              {/* 섹션 접기 — 상단 바·서식 툴바와 같은 grid-rows 접힘 패턴 */}
              <button
                aria-expanded={!collapsed}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left transition hover:bg-[var(--panel-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                onClick={() =>
                  setCollapsedSections((current) => ({
                    ...current,
                    [section.title]: !collapsed,
                  }))
                }
                data-testid={section.scrollable ? "saved-version-toggle" : undefined}
                type="button"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-bold">
                    {section.title}
                    <span className="ml-1.5 text-xs font-semibold text-[var(--muted)]">
                      {section.items.length}
                    </span>
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={clsx(
                    "h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-300 motion-reduce:transition-none",
                    collapsed && "-rotate-90",
                  )}
                />
              </button>

              <div
                className={clsx(
                  "grid overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-in-out motion-reduce:transition-none",
                  collapsed
                    ? "[grid-template-rows:0fr] opacity-0"
                    : "[grid-template-rows:1fr]",
                )}
              >
                <div
                  aria-label={section.scrollable ? "저장 파일 목록" : undefined}
                  className={clsx(
                    "min-h-0 px-1.5",
                    section.scrollable &&
                      "max-h-[52vh] overscroll-contain pr-2 [scrollbar-gutter:stable]",
                    collapsed
                      ? "invisible overflow-hidden"
                      : section.scrollable
                        ? "overflow-y-auto"
                        : "overflow-hidden",
                  )}
                  data-testid={section.scrollable ? "saved-version-scroll" : undefined}
                  tabIndex={section.scrollable ? 0 : undefined}
                >
                  {section.items.length === 0 ? (
                    <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                      {section.empty}
                    </p>
                  ) : (
              groupVersionsByDate(section.items).map((group) => (
                <div className="mt-2" key={group.label}>
                  <p className="text-[11px] font-bold text-[var(--muted)]">
                    {group.label}
                  </p>
                  <ul className="mt-1.5 space-y-1.5">
                    {group.items.map((version) => {
                      const isHead = version.revision === currentRevision;

                      return (
                        <li
                          className="rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2"
                          key={version.id}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="min-w-0 truncate text-xs font-bold text-[var(--foreground)]">
                              {formatVersionTime(version.createdAt)}
                              <span className="ml-1.5 font-semibold text-[var(--muted)]">
                                {versionKindLabels[version.kind] ?? "저장"} ·{" "}
                                {formatNumber(version.characterCount)}자
                              </span>
                            </span>
                            {isHead ? (
                              <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[color-mix(in_srgb,var(--accent)_28%,transparent)] bg-[color-mix(in_srgb,var(--accent)_9%,white)] px-2.5 text-[11px] font-bold text-[var(--accent)]">
                                <Check aria-hidden="true" className="h-3.5 w-3.5" />
                                현재 버전
                              </span>
                            ) : (
                              <span className="flex shrink-0 items-center gap-1">
                                <button
                                  aria-label={restoringId === version.id ? "복원 중" : "복원"}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--accent)] shadow-sm transition hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--line))] hover:bg-[var(--panel)] disabled:cursor-not-allowed disabled:opacity-50"
                                  disabled={busy !== null || restoringId !== null || deletingId !== null}
                                  onClick={() => void handleRestoreClick(version)}
                                  title={restoringId === version.id ? "복원 중" : "복원"}
                                  type="button"
                                >
                                  {restoringId === version.id ? (
                                    <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  aria-label="저장 기록 삭제"
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--line)] bg-white text-[var(--muted)] shadow-sm transition hover:border-[#efcaca] hover:bg-[#fff7f7] hover:text-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-50"
                                  disabled={busy !== null || restoringId !== null || deletingId !== null}
                                  onClick={() => void handleDeleteClick(version)}
                                  title="저장 기록 삭제"
                                  type="button"
                                >
                                  {deletingId === version.id ? (
                                    <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </span>
                            )}
                          </div>
                          {version.bodyPreview ? (
                            <p className="mt-1 truncate text-xs leading-5 text-[var(--muted)]">
                              {version.bodyPreview}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
                  )}
                </div>
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}

function groupVersionsByDate(versions: WritingManuscriptVersionSummary[]) {
  const groups: Array<{
    items: WritingManuscriptVersionSummary[];
    label: string;
  }> = [];

  for (const version of versions) {
    const label = formatVersionDate(version.createdAt);
    const lastGroup = groups[groups.length - 1];

    if (lastGroup && lastGroup.label === label) {
      lastGroup.items.push(version);
    } else {
      groups.push({ items: [version], label });
    }
  }

  return groups;
}

function toKstDate(value: string) {
  return new Date(new Date(value).getTime() + 9 * 60 * 60 * 1000);
}

function formatVersionDate(value: string) {
  const kst = toKstDate(value);

  return `${kst.getUTCFullYear()}년 ${kst.getUTCMonth() + 1}월 ${kst.getUTCDate()}일`;
}

function formatVersionTime(value: string) {
  const kst = toKstDate(value);
  const hour = String(kst.getUTCHours()).padStart(2, "0");
  const minute = String(kst.getUTCMinutes()).padStart(2, "0");

  return `${hour}:${minute}`;
}

function formatSavedAt(value: string) {
  const date = new Date(value);
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const year = String(kst.getUTCFullYear()).slice(2);
  const month = kst.getUTCMonth() + 1;
  const day = kst.getUTCDate();
  const hour = String(kst.getUTCHours()).padStart(2, "0");
  const minute = String(kst.getUTCMinutes()).padStart(2, "0");

  return `${year}. ${month}. ${day}. ${hour}:${minute}`;
}

function isLayoutMode(value: string | null): value is LayoutMode {
  return (
    value === "draft" ||
    value === "drawer" ||
    value === "splitLeft" ||
    value === "splitRight"
  );
}

function isCompanionView(value: string | null): value is CompanionView {
  return (
    value === "analysis" ||
    value === "chapters" ||
    value === "insight" ||
    value === "settings" ||
    value === "memo" ||
    value === "image" ||
    value === "assistant" ||
    value === "voice" ||
    value === "reader"
  );
}

function isConflictSaveError(error: unknown) {
  return (
    error instanceof Error && error.name === "ManuscriptSaveConflictError"
  );
}

function isVisibleCompanionView(value: CompanionView) {
  return !FOCUS_MVP || focusMvpCompanionViews.has(value);
}

function confirmAnalysisCost(label: string) {
  return window.confirm(
    `${label}을 실행할까요?\n\nAI 분석에는 OpenAI API 비용이 발생할 수 있습니다. 한도 5달러 환경에서는 실수로 여러 번 누르지 않도록 확인 후 진행하세요.`,
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
