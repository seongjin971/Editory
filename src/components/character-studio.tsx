"use client";

import { ChevronDown, Plus, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  createCharacterConcept,
  deleteCharacterConcept,
  importAnalyzedCharactersAsConcepts,
  saveCharacterConcept,
} from "@/app/actions";
import { SaveStatusBadge } from "@/components/editor/save-status-badge";
import { roleLabels } from "@/lib/labels";

type CharacterConceptItem = {
  arcEnd: string;
  arcStart: string;
  arcTurningPoint: string;
  appearance: string;
  backstory: string;
  conflict: string;
  description: string;
  desire: string;
  fear: string;
  goal: string;
  id: string;
  logline: string;
  motivation: string;
  name: string;
  plotFunction: string;
  relationshipNotes: string;
  role: string;
  secret: string;
  status: string;
  strength: string;
  tagsJson: string;
  voice: string;
  weakness: string;
  wound: string;
};

type EditableField = Exclude<keyof CharacterConceptItem, "id" | "tagsJson"> | "tags";
type SaveStatus = "dirty" | "error" | "saved" | "saving";

const AUTO_SAVE_DELAY_MS = 1_800;

export function CharacterStudio({
  concepts,
  embedded = false,
  projectId,
}: {
  concepts: CharacterConceptItem[];
  embedded?: boolean;
  projectId: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState(concepts);
  const [busy, setBusy] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [selectedId, setSelectedId] = useState<string | null>(concepts[0]?.id ?? null);
  const [changeTick, setChangeTick] = useState(0);
  const itemsRef = useRef(items);
  const selectedIdRef = useRef(selectedId);
  const dirtyIdsRef = useRef(new Set<string>());
  const changeSequenceRef = useRef(new Map<string, number>());
  const savePromiseRef = useRef<Promise<boolean> | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const selectedConcept = items.find((concept) => concept.id === selectedId) ?? null;
  const plannedCount = items.filter((concept) => concept.status === "planned").length;
  const revisionCount = items.filter(
    (concept) => concept.status === "needs_revision",
  ).length;

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    setItems((current) =>
      concepts.map((serverConcept) => {
        if (!dirtyIdsRef.current.has(serverConcept.id)) {
          return serverConcept;
        }
        return current.find((concept) => concept.id === serverConcept.id) ?? serverConcept;
      }),
    );
    if (!selectedIdRef.current && concepts[0]) {
      setSelectedId(concepts[0].id);
    }
  }, [concepts]);

  const persistConcept = useCallback(
    async (conceptId: string | null): Promise<boolean> => {
      if (!conceptId) {
        return true;
      }

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (savePromiseRef.current) {
        const previousSaveSucceeded = await savePromiseRef.current;
        if (!previousSaveSucceeded) {
          return false;
        }
      }

      while (dirtyIdsRef.current.has(conceptId)) {
        const snapshot = itemsRef.current.find((concept) => concept.id === conceptId);
        if (!snapshot) {
          return true;
        }

        const capturedSequence = changeSequenceRef.current.get(conceptId) ?? 0;
        if (selectedIdRef.current === conceptId) {
          setSaveStatus("saving");
          setSaveError(null);
        }

        const saveRequest = saveCharacterConcept({
          ...snapshot,
          conceptId: snapshot.id,
          projectId,
          tags: formatTagsForInput(parseTags(snapshot.tagsJson)),
        })
          .then((result) => {
            setItems((current) =>
              current.map((concept) =>
                concept.id === conceptId
                  ? { ...concept, status: result.status }
                  : concept,
              ),
            );
            if ((changeSequenceRef.current.get(conceptId) ?? 0) === capturedSequence) {
              dirtyIdsRef.current.delete(conceptId);
            }
            if (selectedIdRef.current === conceptId) {
              setSaveStatus(
                dirtyIdsRef.current.has(conceptId) ? "dirty" : "saved",
              );
            }
            return true;
          })
          .catch((error: unknown) => {
            if (selectedIdRef.current === conceptId) {
              setSaveError(
                error instanceof Error && error.message
                  ? error.message
                  : "인물 설정을 저장하지 못했습니다.",
              );
              setSaveStatus("error");
            }
            return false;
          })
          .finally(() => {
            savePromiseRef.current = null;
          });

        savePromiseRef.current = saveRequest;
        const succeeded = await saveRequest;
        if (!succeeded) {
          return false;
        }
      }

      return true;
    },
    [projectId],
  );

  useEffect(() => {
    if (!selectedId || !dirtyIdsRef.current.has(selectedId)) {
      return;
    }

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistConcept(selectedId);
    }, AUTO_SAVE_DELAY_MS);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [changeTick, persistConcept, selectedId]);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      const currentId = selectedIdRef.current;
      if (!currentId || !dirtyIdsRef.current.has(currentId)) {
        return;
      }
      void persistConcept(currentId);
      event.preventDefault();
    }

    function handleDocumentClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      const anchor = target instanceof Element ? target.closest("a[href]") : null;
      const currentId = selectedIdRef.current;
      if (!(anchor instanceof HTMLAnchorElement) || !currentId) {
        return;
      }
      if (!dirtyIdsRef.current.has(currentId) || anchor.target || anchor.download) {
        return;
      }

      const destination = new URL(anchor.href, window.location.href);
      if (destination.href === window.location.href || destination.hash) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      void persistConcept(currentId).then((saved) => {
        if (saved) {
          window.location.assign(destination.href);
        }
      });
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [persistConcept]);

  function updateConcept(field: EditableField, value: string) {
    const conceptId = selectedIdRef.current;
    if (!conceptId) {
      return;
    }

    setItems((current) => {
      const next = current.map((concept) => {
        if (concept.id !== conceptId) {
          return concept;
        }
        return {
          ...concept,
          ...(field === "tags"
            ? { tagsJson: JSON.stringify(parseTagsInput(value)) }
            : { [field]: value }),
          ...(concept.status === "analysis_draft" && field !== "status"
            ? { status: "draft" }
            : {}),
        };
      });
      itemsRef.current = next;
      return next;
    });
    dirtyIdsRef.current.add(conceptId);
    changeSequenceRef.current.set(
      conceptId,
      (changeSequenceRef.current.get(conceptId) ?? 0) + 1,
    );
    setSaveError(null);
    setSaveStatus("dirty");
    setChangeTick((current) => current + 1);
  }

  async function handleSelectConcept(conceptId: string) {
    if (conceptId === selectedIdRef.current) {
      return;
    }
    if (await persistConcept(selectedIdRef.current)) {
      setSelectedId(conceptId);
      setSaveError(null);
      setSaveStatus(dirtyIdsRef.current.has(conceptId) ? "dirty" : "saved");
    }
  }

  async function handleCreateConcept() {
    if (!(await persistConcept(selectedIdRef.current))) {
      return;
    }
    setBusy("create");
    try {
      const result = await createCharacterConcept(projectId);
      setSelectedId(result.conceptId);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleImportAnalyzedCharacters() {
    if (!(await persistConcept(selectedIdRef.current))) {
      return;
    }
    setBusy("import");
    setImportMessage(null);
    try {
      const result = await importAnalyzedCharactersAsConcepts({ projectId });
      if ("error" in result && result.error) {
        setImportMessage(result.error);
        return;
      }
      if ("ok" in result && result.ok) {
        setImportMessage(`${result.created}명 추가, ${result.skipped}명은 이미 있어 건너뜀`);
        setSelectedId(null);
        router.refresh();
      }
    } catch (error) {
      setImportMessage(
        error instanceof Error && error.message
          ? error.message
          : "분석 인물을 가져오지 못했습니다.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleDeleteConcept(conceptId: string) {
    if (!window.confirm("이 인물 설정을 삭제할까요?")) {
      return;
    }
    setBusy("delete");
    try {
      dirtyIdsRef.current.delete(conceptId);
      await deleteCharacterConcept({ conceptId, projectId });
      setSelectedId(null);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {!embedded ? (
        <header className="rounded-lg border border-[var(--line)] bg-white p-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h2 className="text-2xl font-bold">인물 설계</h2>
              <Link
                className="mt-4 inline-flex h-9 items-center justify-center rounded-md border border-[var(--line)] px-3 text-sm font-semibold text-[#34413b] hover:border-[#9aa6a0]"
                href={`/projects/${projectId}/analysis`}
              >
                분석 리포트 보기
              </Link>
            </div>
            <div className="grid w-full grid-cols-3 gap-2 text-sm xl:max-w-sm">
              <Metric label="설계 인물" value={`${items.length}`} />
              <Metric label="설계 완료" value={`${plannedCount}`} />
              <Metric label="수정 필요" value={`${revisionCount}`} />
            </div>
          </div>
        </header>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-white p-3">
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#9cc2bc] bg-[#eef7f4] px-3 text-sm font-semibold text-[#256165] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
          disabled={busy !== null}
          onClick={handleImportAnalyzedCharacters}
          type="button"
        >
          <Sparkles aria-hidden="true" className="h-4 w-4" />
          {busy === "import" ? "가져오는 중" : "분석된 인물 가져오기"}
        </button>
        {importMessage ? (
          <p className="text-sm font-semibold text-[#256165]" role="status">
            {importMessage}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="rounded-lg border border-[var(--line)] bg-white p-4 xl:sticky xl:top-4 xl:self-start">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-bold">설계 인물</h3>
            <button
              className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-[var(--line)] px-3 text-sm font-semibold hover:border-[#9aa6a0]"
              disabled={busy !== null}
              onClick={handleCreateConcept}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              추가
            </button>
          </div>

          <div className="mt-4 space-y-2">
            {items.length === 0 ? (
              <p className="rounded-md border border-dashed border-[#cbd4cf] px-3 py-8 text-center text-sm leading-6 text-[var(--muted)]">
                아직 설계한 인물이 없습니다.
              </p>
            ) : (
              items.map((concept) => (
                <button
                  className={`w-full rounded-md border px-3 py-3 text-left transition ${
                    selectedConcept?.id === concept.id
                      ? "border-[#9cc2bc] bg-[#eef7f4]"
                      : "border-[var(--line)] bg-white hover:border-[#b7c5bf]"
                  }`}
                  key={concept.id}
                  onClick={() => void handleSelectConcept(concept.id)}
                  type="button"
                >
                  <span className="block font-bold">{concept.name}</span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    {roleLabels[concept.role] ?? concept.role} · {statusLabel(concept.status)}
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        {selectedConcept ? (
          <CharacterConceptForm
            concept={selectedConcept}
            key={selectedConcept.id}
            onChange={updateConcept}
            onDelete={() => handleDeleteConcept(selectedConcept.id)}
            onSaveNow={() => void persistConcept(selectedConcept.id)}
            saveError={saveError}
            saveStatus={saveStatus}
          />
        ) : (
          <section className="rounded-lg border border-dashed border-[#cbd4cf] bg-white p-8 text-center">
            <p className="text-sm font-semibold text-[var(--accent)]">인물 콘셉트 시트</p>
            <h3 className="mt-2 text-xl font-bold">아직 설계한 인물이 없습니다</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--muted)]">
              먼저 주요 인물을 하나 만들고 욕망, 약점, 갈등부터 가볍게 적어보세요.
            </p>
            <button
              className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-strong)]"
              disabled={busy !== null}
              onClick={handleCreateConcept}
              type="button"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              첫 인물 만들기
            </button>
          </section>
        )}
      </div>
    </div>
  );
}

function CharacterConceptForm({
  concept,
  onChange,
  onDelete,
  onSaveNow,
  saveError,
  saveStatus,
}: {
  concept: CharacterConceptItem;
  onChange: (field: EditableField, value: string) => void;
  onDelete: () => void;
  onSaveNow: () => void;
  saveError: string | null;
  saveStatus: SaveStatus;
}) {
  const isAnalysisDraft = concept.status === "analysis_draft";
  const expandAll = concept.role === "protagonist";
  const [tagsInput, setTagsInput] = useState(
    formatTagsForInput(parseTags(concept.tagsJson)),
  );

  return (
    <section className="min-w-0 rounded-lg border border-[var(--line)] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-[var(--accent)]">인물 콘셉트 시트</p>
            {isAnalysisDraft ? (
              <span className="rounded-full bg-[#eef7f4] px-2.5 py-1 text-xs font-bold text-[#256165]">
                분석에서 가져옴
              </span>
            ) : null}
          </div>
          <h3 className="mt-1 text-2xl font-bold">{concept.name || "새 인물"}</h3>
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
            변경 사항은 입력을 멈춘 뒤 자동으로 저장됩니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <SaveStatusBadge label={saveError ?? undefined} status={saveStatus} />
          {saveStatus === "dirty" || saveStatus === "error" ? (
            <button
              className="h-9 rounded-md border border-[var(--line)] px-3 text-sm font-semibold hover:border-[#9aa6a0]"
              onClick={onSaveNow}
              type="button"
            >
              지금 저장
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <Field label="이름">
          <input
            className="field-input text-xl font-bold"
            onChange={(event) => onChange("name", event.target.value)}
            placeholder="서윤 — 독자가 기억할 인물의 이름"
            value={concept.name}
          />
        </Field>
        <Field label="역할">
          <select
            className="field-input"
            onChange={(event) => onChange("role", event.target.value)}
            value={concept.role}
          >
            {Object.entries(roleLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="상태">
          <select
            className="field-input"
            onChange={(event) => onChange("status", event.target.value)}
            value={isAnalysisDraft ? "draft" : concept.status}
          >
            <option value="draft">초안</option>
            <option value="planned">설계 완료</option>
            <option value="needs_revision">수정 필요</option>
          </select>
        </Field>
        <Field label="태그">
          <input
            className="field-input"
            onChange={(event) => {
              setTagsInput(event.target.value);
              onChange("tags", event.target.value);
            }}
            placeholder="#비밀 #라이벌 — 찾기 쉬운 사용자 태그"
            value={tagsInput}
          />
        </Field>
      </div>

      <div className="mt-4">
        <Field label="한 줄 콘셉트">
          <input
            className="field-input"
            onChange={(event) => onChange("logline", event.target.value)}
            placeholder="왕좌를 거부한 후계자가 백성을 지키기 위해 귀환한다"
            value={concept.logline}
          />
        </Field>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Field label="욕망">
          <textarea
            className="field-textarea"
            onChange={(event) => onChange("desire", event.target.value)}
            placeholder="인정받고 싶다 — 마음 깊은 곳의 갈망"
            value={concept.desire}
          />
        </Field>
        <Field label="약점">
          <textarea
            className="field-textarea"
            onChange={(event) => onChange("weakness", event.target.value)}
            placeholder="도움을 청하면 약해 보인다고 믿어 혼자 감당한다"
            value={concept.weakness}
          />
        </Field>
        <Field label="핵심 갈등">
          <textarea
            className="field-textarea"
            onChange={(event) => onChange("conflict", event.target.value)}
            placeholder="가문을 지키려면 가장 사랑하는 동생을 고발해야 한다"
            value={concept.conflict}
          />
        </Field>
        <Field label="관계 메모">
          <textarea
            className="field-textarea"
            onChange={(event) => onChange("relationshipNotes", event.target.value)}
            placeholder="민호를 경쟁자로 여기지만 위기에서는 가장 먼저 믿는다"
            value={concept.relationshipNotes}
          />
        </Field>
      </div>

      <Accordion
        defaultOpen={
          expandAll || hasValue(concept.description, concept.appearance, concept.voice)
        }
        description="독자가 장면에서 감지하는 겉모습과 말투"
        title="외형과 목소리"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="인물 설명">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("description", event.target.value)}
              placeholder="차분한 인상 뒤에 조급함을 숨기는 젊은 기록관"
              value={concept.description}
            />
          </Field>
          <Field label="외형과 소품">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("appearance", event.target.value)}
              placeholder="낡은 은테 안경과 잉크가 밴 오른손 검지"
              value={concept.appearance}
            />
          </Field>
          <Field label="말투와 문체 감각">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("voice", event.target.value)}
              placeholder="확신이 없을수록 짧고 단정한 문장으로 말한다"
              value={concept.voice}
            />
          </Field>
        </div>
      </Accordion>

      <Accordion
        defaultOpen={
          expandAll ||
          hasValue(
            concept.goal,
            concept.motivation,
            concept.fear,
            concept.wound,
            concept.secret,
          )
        }
        description="행동을 밀어붙이는 이유와 숨겨 둔 감정"
        title="내면 동력"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="겉목표">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("goal", event.target.value)}
              placeholder="왕좌를 되찾는다 — 겉으로 좇는 것"
              value={concept.goal}
            />
          </Field>
          <Field label="동기">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("motivation", event.target.value)}
              placeholder="어머니의 죽음에 대한 죄책감 — 왜 좇는가"
              value={concept.motivation}
            />
          </Field>
          <Field label="두려움">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("fear", event.target.value)}
              placeholder="결국 아버지처럼 권력에 취한 사람이 될까 두렵다"
              value={concept.fear}
            />
          </Field>
          <Field label="상처">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("wound", event.target.value)}
              placeholder="어린 시절 자신의 선택 때문에 친구를 잃었다"
              value={concept.wound}
            />
          </Field>
          <Field label="비밀">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("secret", event.target.value)}
              placeholder="반란군의 암호를 이미 해독했다는 사실을 숨긴다"
              value={concept.secret}
            />
          </Field>
        </div>
      </Accordion>

      <Accordion
        defaultOpen={expandAll || hasValue(concept.strength, concept.plotFunction)}
        description="갈등 속에서 발휘하는 힘과 서사적 임무"
        title="드라마 구조"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="강점">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("strength", event.target.value)}
              placeholder="사람의 거짓말보다 침묵의 이유를 먼저 알아챈다"
              value={concept.strength}
            />
          </Field>
          <Field label="플롯 기능">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("plotFunction", event.target.value)}
              placeholder="봉인된 기록을 찾아 주인공의 믿음을 뒤집는 인물"
              value={concept.plotFunction}
            />
          </Field>
        </div>
      </Accordion>

      <Accordion
        defaultOpen={expandAll || hasValue(concept.backstory)}
        description="현재의 선택을 만든 과거 사건"
        title="백스토리"
      >
        <Field label="백스토리">
          <textarea
            className="field-textarea min-h-28"
            onChange={(event) => onChange("backstory", event.target.value)}
            placeholder="열두 살에 왕실 문서고 화재의 유일한 생존자가 되었다"
            value={concept.backstory}
          />
        </Field>
      </Accordion>

      <Accordion
        defaultOpen={
          expandAll || hasValue(concept.arcStart, concept.arcTurningPoint, concept.arcEnd)
        }
        description="시작의 믿음이 선택을 거쳐 어떻게 달라지는가"
        title="인물 아크"
      >
        <div className="grid gap-4 lg:grid-cols-3">
          <Field label="시작점">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("arcStart", event.target.value)}
              placeholder="진실은 혼자 지켜야 안전하다고 믿는다"
              value={concept.arcStart}
            />
          </Field>
          <Field label="전환점">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("arcTurningPoint", event.target.value)}
              placeholder="비밀을 감춘 탓에 동료가 누명을 쓰자 처음으로 털어놓는다"
              value={concept.arcTurningPoint}
            />
          </Field>
          <Field label="도착점">
            <textarea
              className="field-textarea"
              onChange={(event) => onChange("arcEnd", event.target.value)}
              placeholder="진실은 함께 감당할 때 사람을 살린다는 믿음을 얻는다"
              value={concept.arcEnd}
            />
          </Field>
        </div>
      </Accordion>

      <div className="mt-6 flex justify-start border-t border-[var(--line)] pt-5">
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#e2b9b9] px-4 text-sm font-semibold text-[var(--danger)] hover:bg-[#fff5f5]"
          onClick={onDelete}
          type="button"
        >
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          삭제
        </button>
      </div>
    </section>
  );
}

function Accordion({
  children,
  defaultOpen,
  description,
  title,
}: {
  children: ReactNode;
  defaultOpen: boolean;
  description: string;
  title: string;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <details
      className="group mt-5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)]"
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
      open={isOpen}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <span>
          <span className="block font-bold">{title}</span>
          <span className="mt-1 block text-xs leading-5 text-[var(--muted)]">
            {description}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 shrink-0 transition group-open:rotate-180"
        />
      </summary>
      <div className="border-t border-[var(--line)] bg-white p-4">{children}</div>
    </details>
  );
}

function Field({ children, label }: { children: ReactNode; label: string }) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-[#6b746f]">{label}</span>
      <div className="mt-2">{children}</div>
    </label>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-[#f7f9f7] p-3">
      <p className="text-xs font-bold text-[#6b746f]">{label}</p>
      <p className="mt-1 text-lg font-bold text-[#25302b]">{value}</p>
    </div>
  );
}

function parseTags(value: string) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === "string")
      : [];
  } catch {
    return [];
  }
}

function parseTagsInput(value: string) {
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

function formatTagsForInput(tags: string[]) {
  return tags.map((tag) => `#${tag.replace(/^#/, "")}`).join(" ");
}

function hasValue(...values: string[]) {
  return values.some((value) => value.trim().length > 0);
}

function statusLabel(value: string) {
  const labels: Record<string, string> = {
    analysis_draft: "분석에서 가져옴",
    draft: "초안",
    needs_revision: "수정 필요",
    planned: "설계 완료",
  };
  return labels[value] ?? value;
}
