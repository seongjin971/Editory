"use client";

import type { JSONContent } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  ChevronDown,
  FilePlus2,
  FileUp,
  Focus,
  PanelLeft,
  PanelRight,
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
import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import {
  analyzeChapterFromWorkspace,
  analyzeProjectFromWorkspace,
  createBlankManuscript,
  deleteWritingManuscript,
  importWordManuscript,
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
import {
  StoryInsightPanel,
  type StoryInsightData,
} from "@/components/editor/story-insight-panel";
import { WritingAssistantPanel } from "@/components/editor/writing-assistant-panel";
import { WritingStatsBar } from "@/components/editor/writing-stats-bar";
import { TextToSpeechControls } from "@/components/voice/TextToSpeechControls";
import { VoiceDraftPanel } from "@/components/voice/VoiceDraftPanel";
import { VoiceMicProvider } from "@/components/voice/voice-mic-context";
import {
  parseEditorSettings,
  type EditorSettings,
} from "@/lib/editor-settings";
import { FOCUS_MVP } from "@/lib/feature-flags";
import { countCharacters, formatNumber } from "@/lib/format";
import { roleLabels } from "@/lib/labels";

type WritingManuscript = {
  body: string;
  chapterNumber: number;
  contentHtml: string | null;
  contentJson: string | null;
  editorSettings: string | null;
  id: string;
  memo: string;
  title: string;
  updatedAt: string;
};

type Draft = {
  body: string;
  chapterNumber: number;
  contentHtml: string;
  contentJson: string;
  manuscriptId: string | null;
  memo: string;
  title: string;
};

type EditorSeed = {
  content: JSONContent | string;
  key: string;
};

type BusyState = null | "save" | "new" | "delete" | "chapter" | "project" | "import";
type LayoutMode = "draft" | "splitLeft" | "splitRight";
type CompanionView =
  | "timeline"
  | "storyline"
  | "characters"
  | "plot"
  | "chapters"
  | "insight"
  | "settings"
  | "memo"
  | "image"
  | "relationships"
  | "assistant"
  | "voice"
  | "reader";
type CommandMenu = null | "view" | "analysis";

type ImageReference = {
  memo: string;
  url: string;
};

const companionLabels: Record<CompanionView, string> = {
  timeline: "타임라인",
  storyline: "스토리라인",
  characters: "등장인물",
  plot: "플롯",
  chapters: "챕터",
  insight: "AI 인사이트",
  settings: "문서 설정",
  memo: "메모",
  image: "이미지 참고",
  relationships: "관계도",
  assistant: "집필 점검",
  voice: "음성 입력",
  reader: "읽어주기",
};

const companionSectionLabels: Record<CompanionView, string> = {
  chapters: "작가 자료",
  memo: "작가 자료",
  settings: "작가 자료",
  image: "작가 자료",
  timeline: "분석 자료",
  storyline: "분석 자료",
  characters: "분석 자료",
  plot: "분석 자료",
  insight: "분석 자료",
  relationships: "분석 자료",
  assistant: "집필 도구",
  voice: "집필 도구",
  reader: "집필 도구",
};

const focusMvpCompanionViews = new Set<CompanionView>([
  "chapters",
  "memo",
  "settings",
  "assistant",
  "insight",
]);

type WritingWorkspaceProps = {
  initialManuscriptId: string | null;
  insight: StoryInsightData | null;
  manuscripts: WritingManuscript[];
  nextChapterNumber: number;
  projectId: string;
};

export function WritingWorkspace({
  initialManuscriptId,
  insight,
  manuscripts,
  nextChapterNumber,
  projectId,
}: WritingWorkspaceProps) {
  const router = useRouter();
  const basePath = `/projects/${projectId}`;
  const initialSelectedId =
    initialManuscriptId && manuscripts.some((item) => item.id === initialManuscriptId)
      ? initialManuscriptId
      : manuscripts[0]?.id ?? null;
  const initialManuscript =
    manuscripts.find((item) => item.id === initialSelectedId) ?? null;
  const initialDraft = makeDraft(initialManuscript, nextChapterNumber);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [draft, setDraft] = useState<Draft>(() => initialDraft);
  const [editorSeed, setEditorSeed] = useState<EditorSeed>(() =>
    makeEditorSeed(initialDraft),
  );
  const [settings, setSettings] = useState<EditorSettings>(() =>
    parseEditorSettings(initialManuscript?.editorSettings),
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<BusyState>(null);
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
  const [focusMode, setFocusMode] = useState(false);
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>("splitLeft");
  const [companionView, setCompanionViewState] =
    useState<CompanionView>("chapters");
  const [companionPercent, setCompanionPercent] = useState(38);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [openMenu, setOpenMenu] = useState<CommandMenu>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [imageReference, setImageReference] = useState<ImageReference>({
    memo: "",
    url: "",
  });

  const selectedManuscript = useMemo(
    () => manuscripts.find((manuscript) => manuscript.id === selectedId) ?? null,
    [manuscripts, selectedId],
  );
  const characterCount = countCharacters(draft.body);
  const paragraphCount = draft.body
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean).length;
  const saveStatus = busy === "save" ? "saving" : dirty ? "dirty" : "saved";
  const showCompanion = layoutMode !== "draft";
  const imageStorageKey = `editory:image-reference:${projectId}`;
  const initialContent = editorSeed.content;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const storedLayout = window.localStorage.getItem(
        `editory:write-layout-v2:${projectId}`,
      );
      const storedCompanionView = window.localStorage.getItem(
        `editory:companion-view:${projectId}`,
      );
      const storedPercent = Number(
        window.localStorage.getItem(`editory:split-percent:${projectId}`),
      );

      if (isLayoutMode(storedLayout)) {
        setLayoutModeState(storedLayout);
      }

      if (isCompanionView(storedCompanionView)) {
        setCompanionViewState(
          isVisibleCompanionView(storedCompanionView) ? storedCompanionView : "chapters",
        );
      }

      if (Number.isFinite(storedPercent)) {
        setCompanionPercent(clamp(storedPercent, 24, 56));
      }

      storageLoadedRef.current = true;
    }, 0);

    return () => window.clearTimeout(timer);
  }, [projectId]);

  useEffect(() => {
    if (!storageLoadedRef.current) {
      return;
    }

    window.localStorage.setItem(`editory:write-layout-v2:${projectId}`, layoutMode);
  }, [layoutMode, projectId]);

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
    if (!showCompanion || (event.pointerType === "mouse" && event.button !== 0)) {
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
    setOpenMenu(null);
  }

  function setCompanionView(nextView: CompanionView) {
    setCompanionViewState(isVisibleCompanionView(nextView) ? nextView : "chapters");

    if (layoutMode === "draft") {
      setLayoutModeState("splitLeft");
    }

    setOpenMenu(null);
  }

  function updateDraft(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
    setDirty(true);
  }

  function updateSettings(next: EditorSettings) {
    setSettings(next);
    setDirty(true);
  }

  function handleEditorChange(snapshot: RichEditorSnapshot) {
    editorSnapshotRef.current = snapshot;
    setDraft((current) => ({ ...current, ...snapshot }));
    setDirty(true);
  }

  function handleEditorReady(nextEditor: Editor | null) {
    editorRef.current = nextEditor;
    setEditor(nextEditor);

    if (nextEditor) {
      editorSnapshotRef.current = makeEditorSnapshot(nextEditor);
    }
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
      setDirty(true);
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
    setDirty(true);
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

  function selectManuscript(manuscriptId: string) {
    if (dirty && !window.confirm("저장하지 않은 변경을 버리고 이동할까요?")) {
      return;
    }

    const manuscript = manuscripts.find((item) => item.id === manuscriptId);
    if (!manuscript) {
      return;
    }

    const nextDraft = makeDraft(manuscript, nextChapterNumber);
    setSelectedId(manuscriptId);
    setDraft(nextDraft);
    setEditorSeed(makeEditorSeed(nextDraft));
    setSettings(parseEditorSettings(manuscript.editorSettings));
    setDirty(false);
    setEditor(null);
    setLastSavedAt(null);
    router.replace(`${basePath}/write?manuscriptId=${manuscriptId}`, {
      scroll: false,
    });
  }

  async function persistDraft() {
    const title = draft.title.trim();

    if (!title) {
      throw new Error("챕터 제목을 입력해 주세요.");
    }

    const liveEditor = editorRef.current ?? editor;
    const editorSnapshot = liveEditor
      ? makeEditorSnapshot(liveEditor)
      : editorSnapshotRef.current;
    const body = editorSnapshot?.body ?? draft.body;
    const contentHtml = editorSnapshot?.contentHtml ?? draft.contentHtml;
    const contentJson = editorSnapshot?.contentJson ?? draft.contentJson;
    const saved = await saveWritingManuscript({
      projectId,
      manuscriptId: draft.manuscriptId,
      chapterNumber: draft.chapterNumber,
      title,
      body,
      contentHtml,
      contentJson,
      editorSettings: JSON.stringify(settings),
      memo: draft.memo,
    });

    setSelectedId(saved.manuscriptId);
    setDraft((current) => ({
      ...current,
      body,
      contentHtml,
      contentJson,
      manuscriptId: saved.manuscriptId,
      title,
    }));
    setDirty(false);
    setLastSavedAt(saved.updatedAt);
    router.replace(`${basePath}/write?manuscriptId=${saved.manuscriptId}`, {
      scroll: false,
    });
    router.refresh();

    return saved.manuscriptId;
  }

  async function handleSave() {
    try {
      setBusy("save");
      await persistDraft();
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateChapter() {
    if (dirty && !window.confirm("현재 변경 사항을 저장하지 않고 새 챕터를 만들까요?")) {
      return;
    }

    try {
      setOpenMenu(null);
      setBusy("new");
      const result = await createBlankManuscript(projectId);
      setSelectedId(result.manuscriptId);
      setDirty(false);
      setEditor(null);
      router.replace(`${basePath}/write?manuscriptId=${result.manuscriptId}`, {
        scroll: false,
      });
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

      setSelectedId(importedManuscriptId);
      setDirty(false);
      setEditor(null);
      router.replace(`${basePath}/write?manuscriptId=${importedManuscriptId}`, {
        scroll: false,
      });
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

  async function handleDeleteChapter() {
    if (!draft.manuscriptId || !window.confirm("이 챕터를 삭제할까요?")) {
      return;
    }

    try {
      setOpenMenu(null);
      setBusy("delete");
      const result = await deleteWritingManuscript({
        projectId,
        manuscriptId: draft.manuscriptId,
      });

      setSelectedId(result.nextManuscriptId);
      setDirty(false);
      setEditor(null);
      router.replace(
        result.nextManuscriptId
          ? `${basePath}/write?manuscriptId=${result.nextManuscriptId}`
          : `${basePath}/write`,
        { scroll: false },
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleAnalyzeChapter() {
    if (!confirmAnalysisCost("현재 챕터 분석")) {
      return;
    }

    try {
      setBusy("chapter");
      const manuscriptId = await persistDraft();
      await analyzeChapterFromWorkspace({ projectId, manuscriptId });
      router.push(`${basePath}/analysis`);
      router.refresh();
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
      await persistDraft();
      await analyzeProjectFromWorkspace(projectId);
      router.push(`${basePath}/analysis`);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  const commandBar = (
    <header className="mb-4 rounded-2xl border border-[var(--line)] bg-white px-3 py-3 shadow-sm">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
            집필 작업공간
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

          <CommandMenuButton
            label="API 분석"
            menu="analysis"
            onToggle={setOpenMenu}
            openMenu={openMenu}
            tone="cost"
          >
            <MenuItem
              cost
              description="저장 후 현재 챕터만 OpenAI로 분석합니다."
              icon={<Sparkles aria-hidden="true" className="h-4 w-4" />}
              onClick={handleAnalyzeChapter}
            >
              현재 챕터 분석
            </MenuItem>
            <MenuItem
              cost
              description="원고 전체를 보내므로 챕터 분석보다 비용이 더 들 수 있습니다."
              icon={<BarChart3 aria-hidden="true" className="h-4 w-4" />}
              onClick={handleAnalyzeProject}
            >
              전체 프로젝트 분석
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={() => router.push(`${basePath}/analysis`)}>
              최신 리포트 보기
            </MenuItem>
          </CommandMenuButton>

          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white px-3 text-sm font-semibold transition hover:border-[#9aa6a0]"
            onClick={() => setFocusMode(true)}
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

  const manuscriptEditor = (
    <div className={settings.typewriterMode ? "story-typewriter-mode" : ""}>
      <RichManuscriptEditor
        initialContent={initialContent}
        key={editorSeed.key}
        onChange={handleEditorChange}
        onEditorReady={handleEditorReady}
        onEscapeFocusMode={() => setFocusMode(false)}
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
            <p className="text-sm font-semibold text-[var(--accent)]">쓰기</p>
            <input
              className="mt-1 w-full border-0 bg-transparent p-0 text-2xl font-bold outline-none"
              maxLength={160}
              onChange={(event) => updateDraft({ title: event.target.value })}
              value={draft.title}
            />
          </div>
          <SaveStatusBadge status={saveStatus} />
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

  if (focusMode) {
    return (
      <VoiceMicProvider>
        <FocusModeShell onExit={() => setFocusMode(false)}>
          {manuscriptEditor}
        </FocusModeShell>
      </VoiceMicProvider>
    );
  }

  const companionPanel = showCompanion ? (
    <CompanionPanel
      busy={busy}
      characterCount={characterCount}
      companionView={companionView}
      dirty={dirty}
      draft={draft}
      insight={insight}
      lastSavedAt={lastSavedAt}
      manuscripts={manuscripts}
      onCreateChapter={handleCreateChapter}
      onDeleteChapter={handleDeleteChapter}
      onImportWord={handleOpenWordImport}
      onInsertVoiceText={handleInsertVoiceText}
      onMemoChange={(memo) => updateDraft({ memo })}
      onSelectChapter={selectManuscript}
      onSettingsChange={updateSettings}
      onViewChange={setCompanionView}
      getFullEditorText={getFullEditorText}
      getSelectedEditorText={getSelectedEditorText}
      imageReference={imageReference}
      paragraphCount={paragraphCount}
      selectedId={selectedId}
      selectedManuscript={selectedManuscript}
      settings={settings}
      onImageReferenceChange={setImageReference}
    />
  ) : null;
  const companionStyle = { flex: `0 0 ${companionPercent}%` };
  const editorStyle = showCompanion
    ? { flex: "1 1 0%" }
    : undefined;
  const splitHandle = showCompanion ? (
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

  return (
    <VoiceMicProvider>
      <div className="min-h-[calc(100vh-32px)]">
      <input
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={handleImportWordFile}
        ref={wordInputRef}
        type="file"
      />
      {commandBar}

      {importError ? (
        <div className="mb-4 rounded-xl border border-[#efcaca] bg-[#fff7f7] px-4 py-3 text-sm font-semibold text-[var(--danger)]">
          {importError}
        </div>
      ) : null}

      <div
        className={clsx(
          "flex flex-col gap-3 md:gap-1",
          showCompanion && "md:flex-row md:items-stretch",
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
  characterCount,
  companionView,
  dirty,
  draft,
  getFullEditorText,
  getSelectedEditorText,
  imageReference,
  insight,
  lastSavedAt,
  manuscripts,
  onCreateChapter,
  onDeleteChapter,
  onImageReferenceChange,
  onImportWord,
  onInsertVoiceText,
  onMemoChange,
  onSelectChapter,
  onSettingsChange,
  onViewChange,
  paragraphCount,
  selectedId,
  selectedManuscript,
  settings,
}: {
  busy: BusyState;
  characterCount: number;
  companionView: CompanionView;
  dirty: boolean;
  draft: Draft;
  getFullEditorText: () => string;
  getSelectedEditorText: () => string;
  imageReference: ImageReference;
  insight: StoryInsightData | null;
  lastSavedAt: string | null;
  manuscripts: WritingManuscript[];
  onCreateChapter: () => void;
  onDeleteChapter: () => void;
  onImageReferenceChange: (reference: ImageReference) => void;
  onImportWord: () => void;
  onInsertVoiceText: (text: string) => void;
  onMemoChange: (memo: string) => void;
  onSelectChapter: (manuscriptId: string) => void;
  onSettingsChange: (settings: EditorSettings) => void;
  onViewChange: (view: CompanionView) => void;
  paragraphCount: number;
  selectedId: string | null;
  selectedManuscript: WritingManuscript | null;
  settings: EditorSettings;
}) {
  return (
    <aside className="flex h-full min-h-[720px] flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-sm md:h-[calc(100vh-2rem)] md:min-h-0">
      <div className="shrink-0 border-b border-[var(--line)] p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent)]">
          {companionSectionLabels[companionView]}
        </p>
        <h2 className="mt-1 text-lg font-bold">{companionLabels[companionView]}</h2>
        <CompanionTabs activeView={companionView} onViewChange={onViewChange} />
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {companionView === "timeline" ? (
          <TimelineReferencePanel insight={insight} />
        ) : companionView === "storyline" ? (
          <StorylineReferencePanel insight={insight} />
        ) : companionView === "characters" ? (
          <CharacterReferencePanel insight={insight} />
        ) : companionView === "plot" ? (
          <PlotReferencePanel insight={insight} />
        ) : companionView === "relationships" ? (
          <RelationshipMapPanel insight={insight} />
        ) : companionView === "chapters" ? (
          <ChapterReferencePanel
            busy={busy !== null}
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
        ) : companionView === "insight" ? (
          <StoryInsightPanel insight={insight} />
        ) : companionView === "settings" ? (
          <EditorSettingsPanel onChange={onSettingsChange} settings={settings} />
        ) : companionView === "assistant" ? (
          <WritingAssistantPanel text={draft.body} />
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
            busy={busy}
            characterCount={characterCount}
            dirty={dirty}
            draft={draft}
            lastSavedAt={lastSavedAt}
            manuscriptCount={manuscripts.length}
            onDeleteChapter={onDeleteChapter}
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
  onViewChange,
}: {
  activeView: CompanionView;
  onViewChange: (view: CompanionView) => void;
}) {
  const groups: Array<{
    label: string;
    views: Array<{ label: string; value: CompanionView }>;
  }> = [
    {
      label: "작가 자료",
      views: [
        { label: "챕터", value: "chapters" },
        { label: "메모", value: "memo" },
        { label: "이미지", value: "image" },
        { label: "설정", value: "settings" },
      ],
    },
    {
      label: "분석 자료",
      views: [
        { label: "타임라인", value: "timeline" },
        { label: "스토리라인", value: "storyline" },
        { label: "인물", value: "characters" },
        { label: "관계도", value: "relationships" },
        { label: "플롯", value: "plot" },
        { label: "AI 인사이트", value: "insight" },
      ],
    },
    {
      label: "집필 도구",
      views: [
        { label: "문장 점검", value: "assistant" },
        { label: "음성", value: "voice" },
        { label: "읽어주기", value: "reader" },
      ],
    },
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

  return (
    <div className="mt-4 space-y-3">
      {visibleGroups.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 text-[11px] font-bold text-[var(--muted)]">
            {group.label}
          </p>
          <div className="flex flex-wrap gap-1 rounded-md bg-[#eef2ef] p-1 text-sm font-semibold">
            {group.views.map((tab) => (
              <button
                className={clsx(
                  "shrink-0 rounded px-3 py-2",
                  activeView === tab.value
                    ? "bg-white text-[#17484b] shadow-sm"
                    : "text-[#58615c]",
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

function TimelineReferencePanel({ insight }: { insight: StoryInsightData | null }) {
  if (!insight || insight.timeline.length === 0) {
    return <ReferenceEmptyState message="분석 후 사건 타임라인이 여기에 표시됩니다." />;
  }

  return (
    <div className="space-y-3">
      {insight.timeline.map((event) => (
        <article className="rounded-lg border border-[var(--line)] bg-[#f7f9f7] p-4" key={event.id}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[var(--accent)]">
                시간 {event.chronologicalOrder} · 서술 {event.narrativeOrder}
              </p>
              <h3 className="mt-1 font-bold">{event.title}</h3>
            </div>
            <span className="rounded-full bg-white px-2 py-1 text-xs font-semibold text-[#58615c]">
              {Math.round(event.confidence * 100)}%
            </span>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#4c5852]">{event.description}</p>
          <dl className="mt-3 grid gap-2 text-xs text-[var(--muted)]">
            <ReferenceMeta label="시간" value={event.estimatedTimeLabel} />
            <ReferenceMeta label="장소" value={event.location} />
            <ReferenceMeta label="인물" value={event.characters.join(", ")} />
          </dl>
        </article>
      ))}
    </div>
  );
}

function StorylineReferencePanel({ insight }: { insight: StoryInsightData | null }) {
  if (!insight || insight.beats.length === 0) {
    return <ReferenceEmptyState message="분석 후 스토리라인이 여기에 표시됩니다." />;
  }

  return (
    <div className="space-y-3">
      {insight.beats.map((beat, index) => (
        <article className="rounded-lg border border-[var(--line)] bg-[#f7f9f7] p-4" key={beat.id}>
          <p className="text-xs font-bold text-[var(--accent)]">
            비트 {index + 1} · {beat.sourceChapterTitle ?? "출처 미상"}
          </p>
          <h3 className="mt-1 font-bold">{beat.title}</h3>
          <p className="mt-2 text-sm leading-6 text-[#4c5852]">{beat.summary}</p>
        </article>
      ))}
    </div>
  );
}

function CharacterReferencePanel({ insight }: { insight: StoryInsightData | null }) {
  if (!insight || insight.characters.length === 0) {
    return <ReferenceEmptyState message="분석 후 캐릭터 컨셉이 여기에 표시됩니다." />;
  }

  return (
    <div className="space-y-3">
      {insight.characters.map((character) => (
        <details className="rounded-lg border border-[var(--line)] bg-white p-3" key={character.id}>
          <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-bold">{character.name}</h3>
                <span className="rounded-full bg-[#eef2ef] px-2 py-1 text-xs font-semibold text-[#58615c]">
                  {roleLabels[character.role] ?? character.role}
                </span>
              </div>
              <p className="mt-2 line-clamp-1 text-sm text-[#4c5852]">
                {character.arcSummary || character.desire}
              </p>
            </div>
            <div className="w-16">
              <p className="text-right text-xs font-bold text-[var(--accent)]">
                {character.importanceScore}
              </p>
              <div className="mt-2 h-2 rounded-full bg-[#e6ebe8]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{
                    width: `${Math.min(100, Math.max(0, character.importanceScore))}%`,
                  }}
                />
              </div>
            </div>
          </summary>
          <div className="mt-3 grid gap-2 text-sm leading-6 text-[#4c5852]">
            {character.desire ? <p>욕망: {character.desire}</p> : null}
            {character.arcSummary ? <p>아크: {character.arcSummary}</p> : null}
          </div>
        </details>
      ))}
    </div>
  );
}

function PlotReferencePanel({ insight }: { insight: StoryInsightData | null }) {
  if (!insight || insight.beats.length === 0) {
    return <ReferenceEmptyState message="분석 후 플롯 흐름과 갈등 단서가 여기에 표시됩니다." />;
  }

  return (
    <div className="space-y-3">
      {insight.beats.map((beat, index) => (
        <article className="rounded-lg border border-[var(--line)] bg-white p-4" key={beat.id}>
          <p className="text-xs font-bold text-[var(--accent)]">플롯 단계 {index + 1}</p>
          <h3 className="mt-1 font-bold">{beat.title}</h3>
          <p className="mt-2 text-sm leading-6 text-[#4c5852]">{beat.summary}</p>
          {beat.conflict ? (
            <p className="mt-3 rounded-md bg-[#f7f9f7] p-3 text-xs leading-5 text-[#4c5852]">
              갈등: {beat.conflict}
            </p>
          ) : null}
        </article>
      ))}
    </div>
  );
}

function RelationshipMapPanel({ insight }: { insight: StoryInsightData | null }) {
  if (!insight || insight.characters.length === 0) {
    return <ReferenceEmptyState message="분석 후 인물 관계도가 여기에 표시됩니다." />;
  }

  const map = buildRelationshipMap(insight);

  if (map.nodes.length === 0) {
    return <ReferenceEmptyState message="관계도를 그릴 인물 정보가 아직 부족합니다." />;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[var(--line)] bg-[#f7f9f7] p-3 text-sm leading-6 text-[var(--muted)]">
        타임라인에서 함께 등장한 인물을 기준으로 연결 강도를 추정합니다.
      </div>
      <div className="rounded-xl border border-[var(--line)] bg-white p-3">
        <svg
          aria-label="등장인물 관계도"
          className="h-[320px] w-full"
          role="img"
          viewBox="0 0 360 320"
        >
          {map.edges.map((edge) => (
            <line
              key={`${edge.source.id}-${edge.target.id}`}
              stroke="#9cc2bc"
              strokeLinecap="round"
              strokeOpacity={0.35 + Math.min(0.45, edge.weight * 0.12)}
              strokeWidth={Math.min(7, 1.5 + edge.weight)}
              x1={edge.source.x}
              x2={edge.target.x}
              y1={edge.source.y}
              y2={edge.target.y}
            />
          ))}
          {map.nodes.map((node) => (
            <g key={node.id}>
              <circle
                cx={node.x}
                cy={node.y}
                fill={node.isPrimary ? "var(--accent)" : "#eef2ef"}
                r={node.isPrimary ? 28 : 23}
                stroke="#9cc2bc"
                strokeWidth="1.5"
              />
              <text
                fill={node.isPrimary ? "#fff" : "#25302b"}
                fontSize="12"
                fontWeight="700"
                textAnchor="middle"
                x={node.x}
                y={node.y + 4}
              >
                {truncateName(node.name)}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div className="space-y-2">
        {map.nodes.map((node) => (
          <div
            className="rounded-lg border border-[var(--line)] bg-white p-3 text-sm"
            key={node.id}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{node.name}</span>
              <span className="rounded-full bg-[#eef2ef] px-2 py-1 text-xs font-semibold text-[#58615c]">
                {node.connectionCount}개 연결
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {roleLabels[node.role] ?? node.role} · 중요도 {node.importanceScore}
            </p>
          </div>
        ))}
      </div>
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
      <div className="rounded-lg border border-[var(--line)] bg-[#f7f9f7] p-3 text-sm leading-6 text-[var(--muted)]">
        장면 분위기, 인물 콘셉트, 장소 자료 이미지를 원고 옆에 띄워두는 공간입니다.
      </div>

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
          아직 참고 이미지가 없습니다.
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
  onCreateChapter,
  onImportWord,
  onSelectChapter,
  selectedId,
}: {
  busy: boolean;
  chapters: WritingManuscript[];
  onCreateChapter: () => void;
  onImportWord: () => void;
  onSelectChapter: (manuscriptId: string) => void;
  selectedId: string | null;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white text-sm font-semibold transition hover:border-[#9aa6a0]"
          disabled={busy}
          onClick={onCreateChapter}
          type="button"
        >
          <FilePlus2 aria-hidden="true" className="h-4 w-4" />
          새 챕터
        </button>
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-white text-sm font-semibold transition hover:border-[#9aa6a0]"
          disabled={busy}
          onClick={onImportWord}
          type="button"
        >
          <FileUp aria-hidden="true" className="h-4 w-4" />
          Word
        </button>
      </div>
      {chapters.map((chapter) => (
        <button
          className={clsx(
            "w-full rounded-lg border px-3 py-3 text-left transition",
            chapter.id === selectedId
              ? "border-[#9cc2bc] bg-[#eef7f4]"
              : "border-[var(--line)] bg-white hover:border-[#b7c5bf]",
          )}
          key={chapter.id}
          onClick={() => onSelectChapter(chapter.id)}
          type="button"
        >
          <span className="block text-xs font-bold text-[var(--accent)]">
            {chapter.chapterNumber}장
          </span>
          <span className="mt-1 block truncate text-sm font-semibold">
            {chapter.title}
          </span>
          <span className="mt-1 block text-xs text-[var(--muted)]">
            {formatNumber(countCharacters(chapter.body))}자
          </span>
        </button>
      ))}
    </div>
  );
}

function ReferenceMeta({ label, value }: { label: string; value: string }) {
  if (!value) {
    return null;
  }

  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-bold text-[#34413b]">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function buildRelationshipMap(insight: StoryInsightData) {
  const nodes = insight.characters.slice(0, 8).map((character, index, all) => {
    const angle = -Math.PI / 2 + (index / Math.max(1, all.length)) * Math.PI * 2;
    const radius = all.length <= 1 ? 0 : 118;

    return {
      ...character,
      connectionCount: 0,
      isPrimary: index === 0,
      x: 180 + Math.cos(angle) * radius,
      y: 160 + Math.sin(angle) * radius,
    };
  });
  const edgeCounts = new Map<string, number>();

  for (const event of insight.timeline) {
    const eventNodes = event.characters
      .map((name) => findRelationshipNode(nodes, name))
      .filter((node): node is (typeof nodes)[number] => Boolean(node));

    for (let index = 0; index < eventNodes.length; index += 1) {
      for (let nextIndex = index + 1; nextIndex < eventNodes.length; nextIndex += 1) {
        const first = eventNodes[index];
        const second = eventNodes[nextIndex];
        const key = [first.id, second.id].sort().join(":");
        edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
      }
    }
  }

  const edges = Array.from(edgeCounts.entries())
    .map(([key, weight]) => {
      const [sourceId, targetId] = key.split(":");
      const source = nodes.find((node) => node.id === sourceId);
      const target = nodes.find((node) => node.id === targetId);

      if (!source || !target) {
        return null;
      }

      source.connectionCount += 1;
      target.connectionCount += 1;

      return { source, target, weight };
    })
    .filter((edge): edge is NonNullable<typeof edge> => Boolean(edge));

  return { edges, nodes };
}

function normalizeName(value: string) {
  return value.trim().toLowerCase();
}

function findRelationshipNode<
  T extends {
    name: string;
  },
>(nodes: T[], name: string) {
  const normalized = normalizeName(name);

  return nodes.find((node) => {
    const nodeName = normalizeName(node.name);
    if (!nodeName || !normalized) {
      return false;
    }

    return nodeName === normalized || (normalized.length >= 2 && nodeName.includes(normalized)) || (nodeName.length >= 2 && normalized.includes(nodeName));
  });
}

function truncateName(value: string) {
  return value.length > 5 ? `${value.slice(0, 5)}…` : value;
}

function ReferenceEmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-dashed border-[#cbd4cf] bg-[#f7f9f7] p-6 text-sm leading-6 text-[var(--muted)]">
      {message}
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
              API 비용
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

function ChapterMemoPanel({
  busy,
  characterCount,
  dirty,
  draft,
  lastSavedAt,
  manuscriptCount,
  onDeleteChapter,
  onMemoChange,
  paragraphCount,
  selectedManuscript,
}: {
  busy: BusyState;
  characterCount: number;
  dirty: boolean;
  draft: Draft;
  lastSavedAt: string | null;
  manuscriptCount: number;
  onDeleteChapter: () => void;
  onMemoChange: (memo: string) => void;
  paragraphCount: number;
  selectedManuscript: WritingManuscript | null;
}) {
  return (
    <>
      <section className="rounded-lg border border-[var(--line)] bg-[#f7f9f7] p-4">
        <h2 className="font-bold">작업 상태</h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <Stat label="글자 수" value={formatNumber(characterCount)} />
          <Stat label="문단" value={formatNumber(paragraphCount)} />
          <Stat label="챕터" value={formatNumber(manuscriptCount)} />
          <Stat label="상태" value={dirty ? "수정 중" : "저장됨"} />
        </dl>
        <p className="mt-3 text-xs text-[var(--muted)]">
          {lastSavedAt
            ? `마지막 저장 ${formatSavedAt(lastSavedAt)}`
            : selectedManuscript
              ? `마지막 저장 ${formatSavedAt(selectedManuscript.updatedAt)}`
              : "새 원고"}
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

      <section className="rounded-lg border border-[#e2b9b9] bg-white p-4">
        <h2 className="font-bold text-[var(--danger)]">챕터 삭제</h2>
        <button
          className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-[#e2b9b9] bg-white px-4 text-sm font-semibold text-[var(--danger)] transition hover:bg-[#fff5f5] disabled:cursor-not-allowed disabled:text-[#b89191]"
          disabled={busy !== null || !draft.manuscriptId}
          onClick={onDeleteChapter}
          type="button"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          {busy === "delete" ? "삭제 중" : "삭제"}
        </button>
      </section>
    </>
  );
}

function makeDraft(
  manuscript: WritingManuscript | null,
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
    title: manuscript?.title ?? `${nextChapterNumber}장 초안`,
  };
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-white p-3">
      <dt className="text-xs font-bold text-[#6b746f]">{label}</dt>
      <dd className="mt-1 font-semibold text-[#25302b]">{value}</dd>
    </div>
  );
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
  return value === "draft" || value === "splitLeft" || value === "splitRight";
}

function isCompanionView(value: string | null): value is CompanionView {
  return (
    value === "timeline" ||
    value === "storyline" ||
    value === "characters" ||
    value === "plot" ||
    value === "chapters" ||
    value === "insight" ||
    value === "settings" ||
    value === "memo" ||
    value === "image" ||
    value === "relationships" ||
    value === "assistant" ||
    value === "voice" ||
    value === "reader"
  );
}

function isVisibleCompanionView(value: CompanionView) {
  return !FOCUS_MVP || focusMvpCompanionViews.has(value);
}

function confirmAnalysisCost(label: string) {
  return window.confirm(
    `${label}을 실행할까요?\n\n현재 OpenAI 분석 모드에서는 API 비용이 발생할 수 있습니다. 한도 5달러 환경에서는 실수로 여러 번 누르지 않도록 확인 후 진행하세요.`,
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
