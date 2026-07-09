"use client";

import "@xyflow/react/dist/style.css";

import {
  Background,
  BaseEdge,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  getBezierPath,
  useConnection,
  useEdgesState,
  useInternalNode,
  useNodesState,
  useReactFlow,
} from "@xyflow/react";
import type {
  Connection,
  Edge,
  EdgeChange,
  EdgeProps,
  EdgeTypes,
  IsValidConnection,
  InternalNode,
  Node,
  NodeChange,
  NodeOrigin,
  NodeProps,
  NodeTypes,
  OnSelectionChangeFunc,
} from "@xyflow/react";
import {
  Check,
  ImagePlus,
  LayoutGrid,
  Plus,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type { ChangeEvent, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  generateRelationshipMapFromAnalysis,
  saveRelationshipMap,
} from "@/app/actions";
import { RELATIONSHIP_EDITOR_V2 } from "@/lib/feature-flags";
import type { RelationshipMap } from "@/lib/validation";

type RelationshipMapNode = RelationshipMap["nodes"][number];
type RelationshipMapEdge = RelationshipMap["edges"][number];
type EdgeType = RelationshipMapEdge["type"];
type Selection =
  | { id: string; type: "edge" }
  | { id: string; type: "node" }
  | null;

type CharacterNodeData = Record<string, unknown> & {
  color: string;
  group: string;
  imageUrl: string;
  label: string;
  role: string;
};
type RelationshipEdgeData = Record<string, unknown> & {
  label: string;
  relType: EdgeType;
};
type CharacterFlowNode = Node<CharacterNodeData, "character">;
type RelationshipFlowEdge = Edge<RelationshipEdgeData, "relationship">;
type FlowSnapshot = {
  edges: RelationshipFlowEdge[];
  nodes: CharacterFlowNode[];
};
type ActionToastState = {
  id: string;
  message: string;
};

const edgeColors: Record<EdgeType, string> = {
  family: "#3f9d6e",
  ally: "#3f7f9d",
  hostile: "#c0504d",
  romance: "#d9789a",
  neutral: "#9aa6a0",
};

const edgeDashPatterns: Record<EdgeType, string | undefined> = {
  family: undefined,
  ally: "9 6",
  hostile: "2 6",
  romance: undefined,
  neutral: "1 8",
};

const edgeTypeLabels: Record<EdgeType, string> = {
  family: "가족",
  ally: "우호/조력",
  hostile: "대립",
  romance: "로맨스",
  neutral: "중립",
};

const edgeTypes = Object.keys(edgeTypeLabels) as EdgeType[];
const characterColorPresets = [
  "#3f7f9d",
  "#8a6fb0",
  "#5a9bd4",
  "#d9789a",
  "#6fae8a",
  "#c98a3d",
  "#9aa6a0",
  "#c0504d",
];
const nodeOrigin: NodeOrigin = [0.5, 0.5];
const nodeTypes: NodeTypes = { character: CharacterNode };
const relationshipEdgeTypes: EdgeTypes = { relationship: RelationshipEdge };
const groupBoxPaddingX = 95;
const groupBoxPaddingY = 100;
const groupBoxMinWidth = 190;
const groupBoxMinHeight = 200;
const autoLayoutNodeGapX = 180;
const autoLayoutNodeGapY = 170;
const autoLayoutClusterGapX = 300;
const autoLayoutClusterGapY = 260;
const autoLayoutMaxNodesPerRow = 3;
const characterNodeFallbackWidth = 148;
const characterNodeFallbackHeight = 154;
const characterNodeHandleClass =
  "!flex !h-7 !w-7 !items-center !justify-center !border-0 !bg-transparent !opacity-0 !transition-opacity group-hover:!opacity-100";
const selectedCharacterNodeHandleClass = `${characterNodeHandleClass} !opacity-100`;
const characterNodeHandleDotClass =
  "pointer-events-none h-3 w-3 rounded-full border-2 border-white bg-[var(--accent)] transition-all group-hover:h-[17px] group-hover:w-[17px] group-hover:bg-[var(--accent-strong)] group-hover:shadow-[0_0_0_4px_rgba(127,201,202,0.4)]";

export function RelationshipMapEditor({
  initialMap,
  projectId,
}: {
  initialMap: RelationshipMap;
  projectId: string;
}) {
  const initialMapKey = [
    initialMap.nodes.map((node) => node.id).join(","),
    initialMap.edges.map((edge) => edge.id).join(","),
  ].join("|");

  return (
    <ReactFlowProvider>
      <RelationshipMapEditorInner
        initialMap={initialMap}
        key={initialMapKey}
        projectId={projectId}
      />
    </ReactFlowProvider>
  );
}

function RelationshipMapEditorInner({
  initialMap,
  projectId,
}: {
  initialMap: RelationshipMap;
  projectId: string;
}) {
  const [initialFlow] = useState(() => toFlow(initialMap));
  const [nodes, setNodes, onNodesChange] = useNodesState<CharacterFlowNode>(
    initialFlow.nodes,
  );
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<RelationshipFlowEdge>(initialFlow.edges);
  const [selection, setSelection] = useState<Selection>(
    RELATIONSHIP_EDITOR_V2 || !initialFlow.nodes[0]
      ? null
      : { id: initialFlow.nodes[0].id, type: "node" },
  );
  const [past, setPast] = useState<FlowSnapshot[]>([]);
  const [future, setFuture] = useState<FlowSnapshot[]>([]);
  const [actionToast, setActionToast] = useState<ActionToastState | null>(null);
  const [analysisDraftBusy, setAnalysisDraftBusy] = useState(false);
  const [analysisDraftMessage, setAnalysisDraftMessage] = useState<string | null>(
    null,
  );
  const [saveMessage, setSaveMessage] = useState("저장됨");
  const [saveError, setSaveError] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef({
    edges: initialFlow.edges,
    nodes: initialFlow.nodes,
    projectId,
  });
  const saveTimerRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const { fitView } = useReactFlow<CharacterFlowNode, RelationshipFlowEdge>();

  const selectedFlowNode =
    selection?.type === "node"
      ? nodes.find((node) => node.id === selection.id) ?? null
      : null;
  const selectedFlowEdge =
    selection?.type === "edge"
      ? edges.find((edge) => edge.id === selection.id) ?? null
      : null;
  const selectedNode = selectedFlowNode ? toMapNode(selectedFlowNode) : null;
  const selectedEdge = selectedFlowEdge ? toMapEdge(selectedFlowEdge) : null;
  const groupOptions = useMemo(
    () =>
      Array.from(
        new Set(
          nodes
            .map((node) => node.data.group.trim())
            .filter((group) => group.length > 0),
        ),
      ).sort((left, right) => left.localeCompare(right, "ko")),
    [nodes],
  );
  const showInspector =
    !RELATIONSHIP_EDITOR_V2 || Boolean(selectedNode || selectedEdge);

  useEffect(() => {
    latestRef.current = { edges, nodes, projectId };
  });

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
  }, []);

  const flushSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    dirtyRef.current = false;
    setSaveMessage("저장 중");
    const latest = latestRef.current;

    try {
      const result = await saveRelationshipMap({
        mapJson: JSON.stringify(fromFlow(latest.nodes, latest.edges)),
        projectId: latest.projectId,
      });

      if (!result.ok) {
        const message = result.error ?? "저장 실패";

        dirtyRef.current = true;
        setSaveError(message);
        setSaveMessage("저장 실패");
        return false;
      }

      setSaveError(null);
      setSaveMessage("저장됨");
      return true;
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : "저장 실패";

      dirtyRef.current = true;
      setSaveError(message);
      setSaveMessage("저장 실패");
      return false;
    }
  }, []);

  useEffect(() => {
    if (!dirtyRef.current) {
      return;
    }

    setSaveMessage("저장 대기 중");

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      void flushSave();
    }, 600);
  }, [edges, flushSave, nodes, projectId]);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirtyRef.current) {
        return;
      }

      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (dirtyRef.current) {
        dirtyRef.current = false;
        const latest = latestRef.current;

        void saveRelationshipMap({
          mapJson: JSON.stringify(fromFlow(latest.nodes, latest.edges)),
          projectId: latest.projectId,
        });
      }
    };
  }, []);

  useEffect(() => {
    if (!RELATIONSHIP_EDITOR_V2 || !canvasRef.current) {
      return;
    }

    let animationFrame = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = window.requestAnimationFrame(() => {
        void fitView({ duration: 250, padding: 0.14 });
      });
    });

    observer.observe(canvasRef.current);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(animationFrame);
    };
  }, [fitView]);

  const pushHistory = useCallback(() => {
    const snapshot = createFlowSnapshot(nodes, edges);

    setPast((current) => [...current, snapshot].slice(-50));
    setFuture([]);
    setActionToast(null);
  }, [edges, nodes]);

  const undo = useCallback(() => {
    const snapshot = past[past.length - 1];

    if (!snapshot) {
      return;
    }

    const restored = createFlowSnapshot(snapshot.nodes, snapshot.edges);

    setPast((current) => current.slice(0, -1));
    setFuture((current) => [createFlowSnapshot(nodes, edges), ...current]);
    setNodes(restored.nodes);
    setEdges(restored.edges);
    setActionToast(null);
    markDirty();
  }, [edges, markDirty, nodes, past, setEdges, setNodes]);

  const redo = useCallback(() => {
    const snapshot = future[0];

    if (!snapshot) {
      return;
    }

    const restored = createFlowSnapshot(snapshot.nodes, snapshot.edges);

    setFuture((current) => current.slice(1));
    setPast((current) =>
      [...current, createFlowSnapshot(nodes, edges)].slice(-50),
    );
    setNodes(restored.nodes);
    setEdges(restored.edges);
    setActionToast(null);
    markDirty();
  }, [edges, future, markDirty, nodes, setEdges, setNodes]);

  const dismissActionToast = useCallback(() => {
    setActionToast(null);
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target;

      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      const key = event.key.toLowerCase();

      if ((event.metaKey || event.ctrlKey) && key === "z") {
        const action = event.shiftKey ? redo : undo;
        const canRun = event.shiftKey ? future.length > 0 : past.length > 0;

        if (canRun) {
          event.preventDefault();
          action();
        }
        return;
      }

      if (event.ctrlKey && key === "y" && future.length > 0) {
        event.preventDefault();
        redo();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [future.length, past.length, redo, undo]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<CharacterFlowNode>[]) => {
      if (
        changes.some(
          (change) => change.type === "position" || change.type === "remove",
        )
      ) {
        dirtyRef.current = true;
      }

      onNodesChange(changes);
    },
    [onNodesChange],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<RelationshipFlowEdge>[]) => {
      if (changes.some((change) => change.type === "remove")) {
        dirtyRef.current = true;
      }

      onEdgesChange(changes);
    },
    [onEdgesChange],
  );

  const handleSelectionChange =
    useCallback<OnSelectionChangeFunc<CharacterFlowNode, RelationshipFlowEdge>>(
      ({ edges: selectedEdges, nodes: selectedNodes }) => {
        if (selectedNodes[0]) {
          setSelection({ id: selectedNodes[0].id, type: "node" });
          return;
        }

        if (selectedEdges[0]) {
          setSelection({ id: selectedEdges[0].id, type: "edge" });
          return;
        }

        setSelection(null);
      },
      [],
    );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) {
        return;
      }

      if (connection.source === connection.target) {
        return;
      }

      pushHistory();
      const id = crypto.randomUUID();
      const edge: RelationshipFlowEdge = {
        id,
        source: connection.source,
        sourceHandle: connection.sourceHandle,
        target: connection.target,
        targetHandle: connection.targetHandle,
        type: "relationship",
        data: { label: "", relType: "neutral" },
        selected: true,
      };

      markDirty();
      setNodes((current) =>
        current.map((node) =>
          node.selected ? { ...node, selected: false } : node,
        ),
      );
      setEdges((current) => [
        ...current.map((currentEdge) =>
          currentEdge.selected ? { ...currentEdge, selected: false } : currentEdge,
        ),
        edge,
      ]);
      setSelection({ id, type: "edge" });
    },
    [markDirty, pushHistory, setEdges, setNodes],
  );
  const isValidRelationshipConnection =
    useCallback<IsValidConnection<RelationshipFlowEdge>>(
      (connection) => connection.source !== connection.target,
      [],
    );

  function addNode() {
    pushHistory();
    const id = crypto.randomUUID();

    markDirty();
    setNodes((current) => {
      const index = current.length;
      const node: CharacterFlowNode = {
        id,
        type: "character",
        position: {
          x: 180 + (index % 5) * 130,
          y: 140 + Math.floor(index / 5) * 120,
        },
        data: {
          color: "#9cc2bc",
          group: "",
          imageUrl: "",
          label: `인물 ${index + 1}`,
          role: "",
        },
        selected: true,
      };

      return [
        ...current.map((currentNode) =>
          currentNode.selected ? { ...currentNode, selected: false } : currentNode,
        ),
        node,
      ];
    });
    setEdges((current) =>
      current.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)),
    );
    setSelection({ id, type: "node" });
  }

  function autoArrangeNodes() {
    pushHistory();
    markDirty();
    setNodes((current) => arrangeNodesByGroup(current));
    setActionToast({ id: crypto.randomUUID(), message: "자동 정렬됨" });
    window.requestAnimationFrame(() => {
      void fitView({ duration: 450, padding: 0.18 });
    });
  }

  async function createAnalysisDraft(overwrite = false) {
    setAnalysisDraftBusy(true);
    setAnalysisDraftMessage(null);

    try {
      if (dirtyRef.current) {
        const saved = await flushSave();

        if (!saved) {
          setAnalysisDraftMessage(
            "현재 관계도를 먼저 저장하지 못했습니다. 저장 후 다시 시도해 주세요.",
          );
          return;
        }
      }

      let result = await generateRelationshipMapFromAnalysis({
        projectId,
        overwrite,
      });

      if ("needsConfirm" in result && result.needsConfirm) {
        if (!window.confirm("기존 관계도를 분석 초안으로 덮어쓸까요?")) {
          return;
        }

        result = await generateRelationshipMapFromAnalysis({
          projectId,
          overwrite: true,
        });
      }

      if ("error" in result && result.error) {
        setAnalysisDraftMessage(result.error);
        return;
      }

      if ("ok" in result && result.ok) {
        setAnalysisDraftMessage(
          `분석 초안 생성됨: ${result.nodeCount}명 · ${result.edgeCount}개 관계`,
        );
        router.refresh();
      }
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "분석 초안을 만들지 못했습니다.";

      setAnalysisDraftMessage(message);
    } finally {
      setAnalysisDraftBusy(false);
    }
  }

  function updateNode(nodeId: string, patch: Partial<RelationshipMapNode>) {
    markDirty();
    setNodes((current) =>
      current.map((node) =>
        node.id === nodeId
          ? {
              ...node,
              data: {
                ...node.data,
                color: patch.color ?? node.data.color,
                group: patch.group ?? node.data.group,
                imageUrl: patch.imageUrl ?? node.data.imageUrl,
                label: patch.label ?? node.data.label,
                role: patch.role ?? node.data.role,
              },
              position: {
                x: patch.x ?? node.position.x,
                y: patch.y ?? node.position.y,
              },
            }
          : node,
      ),
    );
  }

  function updateEdge(edgeId: string, patch: Partial<RelationshipMapEdge>) {
    markDirty();
    setEdges((current) =>
      current.map((edge) => {
        if (edge.id !== edgeId) {
          return edge;
        }

        const data = edge.data ?? { label: "", relType: "neutral" };

        return {
          ...edge,
          data: {
            ...data,
            label: patch.label ?? data.label,
            relType: patch.type ?? data.relType,
          },
        };
      }),
    );
  }

  function deleteSelectedNode(nodeId: string) {
    pushHistory();
    markDirty();
    setNodes((current) => current.filter((node) => node.id !== nodeId));
    setEdges((current) =>
      current.filter((edge) => edge.source !== nodeId && edge.target !== nodeId),
    );
    setSelection(null);
    setActionToast({ id: crypto.randomUUID(), message: "인물 삭제됨" });
  }

  function deleteSelectedEdge(edgeId: string) {
    pushHistory();
    markDirty();
    setEdges((current) => current.filter((edge) => edge.id !== edgeId));
    setSelection(null);
    setActionToast({ id: crypto.randomUUID(), message: "관계 삭제됨" });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3">
        <div className="flex flex-wrap gap-2">
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-3 text-sm font-semibold text-white hover:bg-[var(--accent-strong)]"
            onClick={addNode}
            type="button"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            인물 추가
          </button>
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold text-[var(--foreground)] hover:border-[var(--accent)]"
            disabled={nodes.length === 0}
            onClick={autoArrangeNodes}
            type="button"
          >
            <LayoutGrid aria-hidden="true" className="h-4 w-4" />
            자동 정렬
          </button>
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel-soft)] px-3 text-sm font-semibold text-[var(--foreground)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={analysisDraftBusy}
            onClick={() => void createAnalysisDraft()}
            type="button"
          >
            <Sparkles aria-hidden="true" className="h-4 w-4" />
            {analysisDraftBusy ? "생성 중" : "분석 초안"}
          </button>
          <button
            aria-label="되돌리기"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--panel)] text-[var(--foreground)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={past.length === 0}
            onClick={undo}
            title="되돌리기"
            type="button"
          >
            <Undo2 aria-hidden="true" className="h-4 w-4" />
          </button>
          <button
            aria-label="다시 실행"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--panel)] text-[var(--foreground)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={future.length === 0}
            onClick={redo}
            title="다시 실행"
            type="button"
          >
            <Redo2 aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--muted)]">
          <div className="group relative">
            <button
              aria-haspopup="true"
              className="inline-flex h-8 items-center rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 text-xs font-semibold text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--foreground)]"
              type="button"
            >
              관계 종류
            </button>
            <div className="absolute right-0 top-full z-40 hidden w-40 pt-2 group-hover:block group-focus-within:block">
              <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--panel)] p-3 shadow-xl">
                {edgeTypes.map((type) => (
                  <span className="flex items-center gap-2" key={type}>
                    <RelationshipLineSample type={type} />
                    {edgeTypeLabels[type]}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--panel-soft)] px-2 py-1">
            {saveMessage === "저장됨" ? (
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
            ) : null}
            {saveMessage}
          </span>
        </div>
      </div>

      {analysisDraftMessage ? (
        <div
          className="rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3 text-sm font-semibold text-[var(--foreground)]"
          role="status"
        >
          {analysisDraftMessage}
        </div>
      ) : null}

      <div
        className={
          RELATIONSHIP_EDITOR_V2
            ? showInspector
              ? "relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]"
              : "grid gap-4"
            : "grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]"
        }
      >
        <section
          className={`relative overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--panel)] ${
            RELATIONSHIP_EDITOR_V2
              ? "h-[min(72vh,860px)] min-h-[480px]"
              : "h-[640px]"
          }`}
          ref={canvasRef}
        >
          {saveError ? (
            <div
              className="absolute inset-x-4 top-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3 text-sm font-semibold text-[var(--foreground)] shadow-sm"
              role="alert"
            >
              <span>저장하지 못했습니다: {saveError}</span>
              <button
                className="inline-flex h-9 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-bold text-[var(--foreground)] hover:bg-[var(--panel-soft)]"
                onClick={() => void flushSave()}
                type="button"
              >
                다시 저장
              </button>
            </div>
          ) : null}
          {nodes.length === 0 ? (
            <div
              className={`absolute inset-x-8 z-10 rounded-lg border border-dashed border-[var(--line)] bg-[color-mix(in_srgb,var(--panel)_92%,transparent)] p-6 text-center text-sm leading-6 text-[var(--muted)] shadow-sm ${
                saveError ? "top-24" : "top-8"
              }`}
            >
              <p className="font-bold text-[var(--foreground)]">
                아직 인물 관계도가 없습니다.
              </p>
              <ol className="mx-auto mt-3 flex max-w-md flex-col gap-1.5 text-left">
                <li>
                  <span className="font-bold text-[var(--accent)]">①</span> 위{" "}
                  <span className="font-semibold">인물 추가</span>로 인물을 만들고
                </li>
                <li>
                  <span className="font-bold text-[var(--accent)]">②</span> 캔버스에서 드래그해 배치하고
                </li>
                <li>
                  <span className="font-bold text-[var(--accent)]">③</span> 노드 가장자리의{" "}
                  <span className="font-semibold">점을 끌어</span> 다른 인물과 연결하세요
                </li>
              </ol>
              <button
                className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={analysisDraftBusy}
                onClick={() => void createAnalysisDraft()}
                type="button"
              >
                <Sparkles aria-hidden="true" className="h-4 w-4" />
                분석 결과로 초안 만들기
              </button>
            </div>
          ) : null}
          {nodes.length > 0 ? (
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-full border border-[var(--line)] bg-[var(--panel)]/90 px-3 py-1 text-xs font-semibold text-[var(--muted)] shadow-sm">
              노드 가장자리의 점을 끌어 인물을 연결하세요
            </div>
          ) : null}
          <ReactFlow<CharacterFlowNode, RelationshipFlowEdge>
            className="bg-[var(--panel-soft)]"
            connectionMode={ConnectionMode.Loose}
            connectionRadius={40}
            edgeTypes={relationshipEdgeTypes}
            edges={edges}
            fitView
            fitViewOptions={{ padding: RELATIONSHIP_EDITOR_V2 ? 0.14 : 0.1 }}
            maxZoom={1.6}
            minZoom={0.35}
            nodeOrigin={nodeOrigin}
            nodeTypes={nodeTypes}
            nodes={nodes}
            isValidConnection={isValidRelationshipConnection}
            onConnect={handleConnect}
            onEdgesChange={handleEdgesChange}
            onNodeDragStart={() => pushHistory()}
            onNodesChange={handleNodesChange}
            onSelectionChange={handleSelectionChange}
            proOptions={{ hideAttribution: true }}
          >
            <GroupBoxes nodes={nodes} />
            <Background color="var(--line)" gap={18} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </section>

        {showInspector ? (
          <aside
            className={
              RELATIONSHIP_EDITOR_V2
                ? "absolute inset-y-0 right-0 z-30 w-[min(340px,92%)] overflow-y-auto rounded-lg border border-[var(--line)] bg-[var(--panel)] p-4 shadow-2xl lg:static lg:inset-auto lg:z-auto lg:h-fit lg:w-auto lg:overflow-visible lg:shadow-sm lg:sticky lg:top-4"
                : "rounded-lg border border-[var(--line)] bg-[var(--panel)] p-4"
            }
          >
            {RELATIONSHIP_EDITOR_V2 ? (
              <button
                className="mb-3 inline-flex h-9 items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--panel)] px-2 text-sm font-semibold text-[var(--muted)] hover:border-[var(--accent)] lg:hidden"
                onClick={() => setSelection(null)}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
                닫기
              </button>
            ) : null}
            {selectedNode ? (
              <NodeInspector
                groupOptions={groupOptions}
                node={selectedNode}
                onChange={(patch) => updateNode(selectedNode.id, patch)}
                onDelete={() => deleteSelectedNode(selectedNode.id)}
              />
            ) : selectedEdge ? (
              <EdgeInspector
                edge={selectedEdge}
                onChange={(patch) => updateEdge(selectedEdge.id, patch)}
                onDelete={() => deleteSelectedEdge(selectedEdge.id)}
              />
            ) : (
              <div className="rounded-md bg-[var(--panel-soft)] p-4 text-sm leading-6 text-[var(--muted)]">
                인물이나 연결선을 선택하면 이름, 역할, 그룹, 색상과 관계 정보를 편집할 수 있습니다.
              </div>
            )}
          </aside>
        ) : null}
      </div>
      {actionToast ? (
        <ActionToast
          key={actionToast.id}
          message={actionToast.message}
          onDismiss={dismissActionToast}
          onUndo={undo}
        />
      ) : null}
    </div>
  );
}

function GroupBoxes({ nodes }: { nodes: CharacterFlowNode[] }) {
  const boxes = useMemo(() => buildGroupBoxes(nodes), [nodes]);

  if (boxes.length === 0) {
    return null;
  }

  return (
    <ViewportPortal>
      {boxes.map((box) => (
        <div
          className="absolute rounded-[28px] border-2 border-dashed border-[var(--accent)]"
          key={box.group}
          style={{
            backgroundColor: `color-mix(in srgb, var(--accent) ${
              RELATIONSHIP_EDITOR_V2 ? "6%" : "10%"
            }, transparent)`,
            height: box.height,
            pointerEvents: "none",
            transform: `translate(${box.x}px, ${box.y}px)`,
            width: box.width,
            zIndex: 0,
          }}
        >
          <span className="absolute left-4 top-[-14px] max-w-[220px] truncate rounded-full border border-[var(--line)] bg-[var(--panel)] px-3 py-1 text-xs font-bold text-[var(--foreground)] shadow-sm">
            {box.group}
          </span>
        </div>
      ))}
    </ViewportPortal>
  );
}

function toFlow(map: RelationshipMap) {
  return {
    nodes: map.nodes.map<CharacterFlowNode>((node) => ({
      id: node.id,
      type: "character",
      position: { x: node.x, y: node.y },
      data: {
        color: node.color,
        group: node.group,
        imageUrl: node.imageUrl ?? "",
        label: node.label,
        role: node.role,
      },
    })),
    edges: map.edges.map<RelationshipFlowEdge>((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: "relationship",
      data: { label: edge.label, relType: edge.type },
    })),
  };
}

function fromFlow(
  rfNodes: CharacterFlowNode[],
  rfEdges: RelationshipFlowEdge[],
): RelationshipMap {
  return {
    nodes: rfNodes.map(toMapNode),
    edges: rfEdges.map(toMapEdge),
  };
}

function toMapNode(node: CharacterFlowNode): RelationshipMapNode {
  return {
    id: node.id,
    label: node.data.label,
    role: node.data.role,
    group: node.data.group,
    color: node.data.color,
    imageUrl: node.data.imageUrl,
    x: node.position.x,
    y: node.position.y,
  };
}

function toMapEdge(edge: RelationshipFlowEdge): RelationshipMapEdge {
  const data = edge.data ?? { label: "", relType: "neutral" };

  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: data.label,
    type: data.relType,
  };
}

function buildGroupBoxes(nodes: CharacterFlowNode[]) {
  const groups = new Map<string, CharacterFlowNode[]>();

  for (const node of nodes) {
    const group = node.data.group.trim();

    if (!group) {
      continue;
    }

    groups.set(group, [...(groups.get(group) ?? []), node]);
  }

  return Array.from(groups.entries()).map(([group, groupNodes]) => {
    const xs = groupNodes.map((node) => node.position.x);
    const ys = groupNodes.map((node) => node.position.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    const rawWidth = maxX - minX + groupBoxPaddingX * 2;
    const rawHeight = maxY - minY + groupBoxPaddingY * 2;
    const width = Math.max(groupBoxMinWidth, rawWidth);
    const height = Math.max(groupBoxMinHeight, rawHeight);

    return {
      group,
      height,
      width,
      x: minX - (width - (maxX - minX)) / 2,
      y: minY - (height - (maxY - minY)) / 2,
    };
  });
}

function arrangeNodesByGroup(nodes: CharacterFlowNode[]) {
  const clusters = buildLayoutClusters(nodes);
  const clusterColumns = Math.max(
    1,
    Math.min(3, Math.ceil(Math.sqrt(clusters.length))),
  );
  const positioned = new Map<string, { x: number; y: number }>();
  let topY = 140;

  for (let rowStart = 0; rowStart < clusters.length; rowStart += clusterColumns) {
    const rowClusters = clusters.slice(rowStart, rowStart + clusterColumns);
    const rowHeight = Math.max(...rowClusters.map((cluster) => cluster.height));
    let leftX = 180;

    for (const cluster of rowClusters) {
      const clusterTopY = topY + (rowHeight - cluster.height) / 2;

      cluster.nodes.forEach((node, index) => {
        const localColumn = index % cluster.columns;
        const localRow = Math.floor(index / cluster.columns);

        positioned.set(node.id, {
          x: leftX + localColumn * autoLayoutNodeGapX,
          y: clusterTopY + localRow * autoLayoutNodeGapY,
        });
      });

      leftX += cluster.width + autoLayoutClusterGapX;
    }

    topY += rowHeight + autoLayoutClusterGapY;
  }

  return nodes.map((node) => {
    const position = positioned.get(node.id);

    return position ? { ...node, position } : node;
  });
}

function buildLayoutClusters(nodes: CharacterFlowNode[]) {
  const clusters = new Map<string, CharacterFlowNode[]>();

  for (const node of nodes) {
    const group = node.data.group.trim() || "기타";

    clusters.set(group, [...(clusters.get(group) ?? []), node]);
  }

  return Array.from(clusters.values()).map((clusterNodes) => {
    const columns = Math.max(
      1,
      Math.min(autoLayoutMaxNodesPerRow, clusterNodes.length),
    );
    const rows = Math.max(1, Math.ceil(clusterNodes.length / columns));

    return {
      columns,
      height: (rows - 1) * autoLayoutNodeGapY,
      nodes: clusterNodes,
      width: (columns - 1) * autoLayoutNodeGapX,
    };
  });
}

function CharacterNode({
  data,
  isConnectable,
  selected,
}: NodeProps<CharacterFlowNode>) {
  const initial = data.label.trim().charAt(0) || "?";
  const connectionInProgress = useConnection(
    (connection) => connection.inProgress,
  );
  const handleClassName = selected || connectionInProgress
    ? selectedCharacterNodeHandleClass
    : characterNodeHandleClass;

  return (
    <div
      className={`group relative w-[148px] rounded-lg border border-[var(--line)] bg-[var(--panel)] p-2 text-center shadow-sm transition ${
        selected ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--panel-soft)] shadow-xl" : ""
      }`}
    >
      <Handle
        className={handleClassName}
        isConnectable={isConnectable}
        position={Position.Left}
        title="끌어서 다른 인물과 연결"
        type="target"
      >
        <span aria-hidden="true" className={characterNodeHandleDotClass} />
      </Handle>
      <div
        className="mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-4 border-[var(--panel)] text-2xl font-extrabold text-white shadow-sm"
        style={{ backgroundColor: data.color }}
      >
        {data.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="" className="h-full w-full object-cover" src={data.imageUrl} />
        ) : (
          <span>{initial}</span>
        )}
      </div>
      <div className="mt-2 px-2 py-1.5">
        <p className="truncate text-sm font-bold text-[var(--foreground)]" title={data.label}>
          {data.label}
        </p>
        <p
          className="truncate text-xs font-semibold text-[var(--muted)]"
          title={data.role || "역할 미정"}
        >
          {data.role || "역할 미정"}
        </p>
        {data.group && !RELATIONSHIP_EDITOR_V2 ? (
          <span
            className="mt-1 inline-flex max-w-full items-center rounded-full bg-[var(--panel-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--muted)]"
            title={data.group}
          >
            <span className="truncate">{data.group}</span>
          </span>
        ) : null}
      </div>
      <Handle
        className={handleClassName}
        isConnectable={isConnectable}
        position={Position.Right}
        title="끌어서 다른 인물과 연결"
        type="source"
      >
        <span aria-hidden="true" className={characterNodeHandleDotClass} />
      </Handle>
      <Handle
        className={handleClassName}
        id="top"
        isConnectable={isConnectable}
        position={Position.Top}
        title="끌어서 다른 인물과 연결"
        type="source"
      >
        <span aria-hidden="true" className={characterNodeHandleDotClass} />
      </Handle>
      <Handle
        className={handleClassName}
        id="bottom"
        isConnectable={isConnectable}
        position={Position.Bottom}
        title="끌어서 다른 인물과 연결"
        type="source"
      >
        <span aria-hidden="true" className={characterNodeHandleDotClass} />
      </Handle>
    </div>
  );
}

function RelationshipEdge({
  data,
  id,
  selected,
  source,
  sourceX: fallbackSourceX,
  sourceY: fallbackSourceY,
  target,
  targetX: fallbackTargetX,
  targetY: fallbackTargetY,
}: EdgeProps<RelationshipFlowEdge>) {
  const relType = data?.relType ?? "neutral";
  const label = data?.label ?? "";
  const color = edgeColors[relType];
  const sourceNode = useInternalNode<CharacterFlowNode>(source);
  const targetNode = useInternalNode<CharacterFlowNode>(target);
  const floatingConnection =
    sourceNode && targetNode
      ? getFloatingEdgeConnection(sourceNode, targetNode)
      : getFallbackFloatingEdgeConnection({
          sourceX: fallbackSourceX,
          sourceY: fallbackSourceY,
          targetX: fallbackTargetX,
          targetY: fallbackTargetY,
        });
  const [edgePath, labelX, labelY] = getBezierPath({
    sourcePosition: floatingConnection.sourcePosition,
    sourceX: floatingConnection.sourcePoint.x,
    sourceY: floatingConnection.sourcePoint.y,
    targetPosition: floatingConnection.targetPosition,
    targetX: floatingConnection.targetPoint.x,
    targetY: floatingConnection.targetPoint.y,
  });

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: color,
          strokeDasharray: edgeDashPatterns[relType],
          strokeLinecap: "round",
          strokeWidth: selected ? 4 : 2.75,
        }}
      />
      {label || relType === "romance" ? (
        <EdgeLabelRenderer>
          <div
            className="absolute inline-flex max-w-[180px] items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--panel)] px-2.5 py-1 text-xs font-bold text-[var(--foreground)] shadow-sm"
            style={{
              pointerEvents: "none",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            {relType === "romance" ? (
              <span className="text-[#d9789a]">❤</span>
            ) : null}
            {label ? <span className="truncate">{label}</span> : null}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

type FloatingConnectionPosition =
  | Position.Bottom
  | Position.Left
  | Position.Right
  | Position.Top;

type FloatingConnectionPoint = {
  x: number;
  y: number;
};

function getFloatingEdgeConnection(
  sourceNode: InternalNode<CharacterFlowNode>,
  targetNode: InternalNode<CharacterFlowNode>,
) {
  const candidates: Array<{
    sourcePosition: FloatingConnectionPosition;
    targetPosition: FloatingConnectionPosition;
  }> = [
    { sourcePosition: Position.Right, targetPosition: Position.Left },
    { sourcePosition: Position.Left, targetPosition: Position.Right },
    { sourcePosition: Position.Bottom, targetPosition: Position.Top },
    { sourcePosition: Position.Top, targetPosition: Position.Bottom },
  ];

  return candidates
    .map((candidate) => {
      const sourcePoint = getFloatingConnectionPoint(
        sourceNode,
        candidate.sourcePosition,
      );
      const targetPoint = getFloatingConnectionPoint(
        targetNode,
        candidate.targetPosition,
      );

      return {
        ...candidate,
        distance: getDistanceSquared(sourcePoint, targetPoint),
        sourcePoint,
        targetPoint,
      };
    })
    .sort((left, right) => left.distance - right.distance)[0];
}

function getFallbackFloatingEdgeConnection({
  sourceX,
  sourceY,
  targetX,
  targetY,
}: {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}) {
  const horizontal = Math.abs(sourceX - targetX) >= Math.abs(sourceY - targetY);

  if (horizontal) {
    const sourceOnLeft = sourceX <= targetX;

    return {
      sourcePoint: { x: sourceX, y: sourceY },
      sourcePosition: sourceOnLeft ? Position.Right : Position.Left,
      targetPoint: { x: targetX, y: targetY },
      targetPosition: sourceOnLeft ? Position.Left : Position.Right,
    };
  }

  const sourceOnTop = sourceY <= targetY;

  return {
    sourcePoint: { x: sourceX, y: sourceY },
    sourcePosition: sourceOnTop ? Position.Bottom : Position.Top,
    targetPoint: { x: targetX, y: targetY },
    targetPosition: sourceOnTop ? Position.Top : Position.Bottom,
  };
}

function getFloatingConnectionPoint(
  node: InternalNode<CharacterFlowNode>,
  position: FloatingConnectionPosition,
) {
  const absolutePosition = node.internals.positionAbsolute;
  const measuredWidth =
    node.measured.width ?? node.width ?? characterNodeFallbackWidth;
  const measuredHeight =
    node.measured.height ?? node.height ?? characterNodeFallbackHeight;
  const handles = [
    ...(node.internals.handleBounds?.source ?? []),
    ...(node.internals.handleBounds?.target ?? []),
  ];
  const handle = handles.find((candidate) => candidate.position === position);

  if (handle) {
    return {
      x: absolutePosition.x + handle.x + handle.width / 2,
      y: absolutePosition.y + handle.y + handle.height / 2,
    };
  }

  return {
    x:
      absolutePosition.x +
      (position === Position.Left
        ? 0
        : position === Position.Right
          ? measuredWidth
          : measuredWidth / 2),
    y:
      absolutePosition.y +
      (position === Position.Top
        ? 0
        : position === Position.Bottom
          ? measuredHeight
          : measuredHeight / 2),
  };
}

function getDistanceSquared(
  sourcePoint: FloatingConnectionPoint,
  targetPoint: FloatingConnectionPoint,
) {
  return (
    (sourcePoint.x - targetPoint.x) ** 2 +
    (sourcePoint.y - targetPoint.y) ** 2
  );
}

function RelationshipLineSample({ type }: { type: EdgeType }) {
  return (
    <span className="relative inline-flex h-3 w-6 shrink-0 items-center">
      <svg aria-hidden="true" height="12" viewBox="0 0 24 12" width="24">
        <line
          stroke={edgeColors[type]}
          strokeDasharray={edgeDashPatterns[type]}
          strokeLinecap="round"
          strokeWidth="3"
          x1="1"
          x2="23"
          y1="6"
          y2="6"
        />
      </svg>
      {type === "romance" ? (
        <span
          aria-hidden="true"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-[var(--panel)] text-[9px] leading-none text-[#d9789a]"
        >
          ❤
        </span>
      ) : null}
    </span>
  );
}

function ActionToast({
  message,
  onDismiss,
  onUndo,
}: {
  message: string;
  onDismiss: () => void;
  onUndo: () => void;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 6000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [onDismiss]);

  return (
    <div
      aria-live="polite"
      className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-lg bg-[#25302b] px-4 py-3 text-sm font-semibold text-white shadow-xl"
    >
      <span>{message}</span>
      <span aria-hidden="true" className="text-white/60">
        ·
      </span>
      <button
        className="font-bold text-[#bfe3dd] underline underline-offset-2 hover:text-white"
        onClick={() => {
          onDismiss();
          onUndo();
        }}
        type="button"
      >
        되돌리기
      </button>
    </div>
  );
}

function createFlowSnapshot(
  nodes: CharacterFlowNode[],
  edges: RelationshipFlowEdge[],
): FlowSnapshot {
  return {
    nodes: nodes.map((node) => ({
      ...node,
      data: { ...node.data },
      position: { ...node.position },
    })),
    edges: edges.map((edge) => ({
      ...edge,
      data: edge.data ? { ...edge.data } : edge.data,
    })),
  };
}

function NodeInspector({
  groupOptions,
  node,
  onChange,
  onDelete,
}: {
  groupOptions: string[];
  node: RelationshipMapNode;
  onChange: (patch: Partial<RelationshipMapNode>) => void;
  onDelete: () => void;
}) {
  const [imageError, setImageError] = useState("");
  const [isResizingImage, setIsResizingImage] = useState(false);

  async function handleImageUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    setImageError("");
    setIsResizingImage(true);

    try {
      const imageUrl = await downscaleImageFile(file);
      onChange({ imageUrl });
    } catch {
      setImageError("이미지를 불러오지 못했습니다.");
    } finally {
      setIsResizingImage(false);
      event.target.value = "";
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-bold text-[var(--accent)]">선택 인물</p>
        <h2 className="mt-1 truncate text-lg font-bold">{node.label}</h2>
      </div>
      <Field label="이름">
        <input
          className="field-input"
          maxLength={80}
          onChange={(event) => onChange({ label: event.target.value })}
          value={node.label}
        />
      </Field>
      <Field label="직책/역할">
        <input
          className="field-input"
          maxLength={200}
          onChange={(event) => onChange({ role: event.target.value })}
          value={node.role}
        />
      </Field>
      <div className="space-y-2">
        <span className="text-sm font-bold">그룹</span>
        <div className="flex flex-wrap gap-2">
          {groupOptions.map((group) => (
            <button
              aria-label={`${group} 그룹 ${node.group === group ? "해제" : "지정"}`}
              aria-pressed={node.group === group}
              className={`inline-flex h-8 items-center justify-center rounded-md border px-2.5 text-xs font-bold transition ${
                node.group === group
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--line)] bg-[var(--panel)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--foreground)]"
              }`}
              key={group}
              onClick={() => onChange({ group: node.group === group ? "" : group })}
              type="button"
            >
              {group}
            </button>
          ))}
        </div>
        <input
          className="field-input"
          maxLength={60}
          onChange={(event) => onChange({ group: event.target.value })}
          placeholder="새 그룹 이름"
          value={node.group}
        />
      </div>
      <Field label="색">
        <div className="space-y-2">
          <div className="flex items-center gap-1">
            {characterColorPresets.map((color) => {
              const selected = node.color.toLowerCase() === color;

              return (
                <button
                  aria-label={`${color} 색상`}
                  aria-pressed={selected}
                  className={`h-7 w-7 shrink-0 rounded-full border-2 border-[var(--panel)] shadow-sm transition ${
                    selected
                      ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--panel)]"
                      : "hover:scale-110"
                  }`}
                  key={color}
                  onClick={() => onChange({ color })}
                  style={{ backgroundColor: color }}
                  title={color}
                  type="button"
                />
              );
            })}
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--muted)]">
            커스텀
            <input
              aria-label="커스텀 색상"
              className="h-8 w-10 cursor-pointer rounded-md border border-[var(--line)] bg-[var(--panel)] p-1"
              onChange={(event) => onChange({ color: event.target.value })}
              type="color"
              value={node.color}
            />
          </label>
        </div>
      </Field>
      <Field label="사진">
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold hover:border-[var(--accent)]">
            <ImagePlus aria-hidden="true" className="h-4 w-4" />
            {isResizingImage ? "처리 중" : "로컬 이미지"}
            <input
              accept="image/*"
              className="sr-only"
              disabled={isResizingImage}
              onChange={handleImageUpload}
              type="file"
            />
          </label>
          {node.imageUrl ? (
            <button
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold hover:bg-[var(--panel-soft)]"
              onClick={() => onChange({ imageUrl: "" })}
              type="button"
            >
              <X aria-hidden="true" className="h-4 w-4" />
              사진 제거
            </button>
          ) : null}
        </div>
        {imageError ? (
          <p className="mt-2 text-xs font-semibold text-[var(--danger)]">
            {imageError}
          </p>
        ) : null}
      </Field>
      <button
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--panel-soft)]"
        onClick={onDelete}
        type="button"
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        인물 삭제
      </button>
    </div>
  );
}

function EdgeInspector({
  edge,
  onChange,
  onDelete,
}: {
  edge: RelationshipMapEdge;
  onChange: (patch: Partial<RelationshipMapEdge>) => void;
  onDelete: () => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-bold text-[var(--accent)]">선택 관계</p>
        <h2 className="mt-1 truncate text-lg font-bold">
          {edge.label || edgeTypeLabels[edge.type]}
        </h2>
      </div>
      <Field label="라벨">
        <input
          className="field-input"
          maxLength={60}
          onChange={(event) => onChange({ label: event.target.value })}
          value={edge.label}
        />
      </Field>
      <Field label="타입">
        <select
          className="field-input"
          onChange={(event) => onChange({ type: event.target.value as EdgeType })}
          value={edge.type}
        >
          {edgeTypes.map((type) => (
            <option key={type} value={type}>
              {edgeTypeLabels[type]}
            </option>
          ))}
        </select>
      </Field>
      <button
        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--panel-soft)]"
        onClick={onDelete}
        type="button"
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
        연결 삭제
      </button>
    </div>
  );
}

function Field({ children, label }: { children: ReactNode; label: string }) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-bold">{label}</span>
      {children}
    </label>
  );
}

async function downscaleImageFile(file: File) {
  const dataUrl = await readFileAsDataUrl(file);
  const image = await loadImage(dataUrl);
  const scale = Math.min(1, 256 / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas is unavailable.");
  }

  canvas.width = width;
  canvas.height = height;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);

  return canvas.toDataURL("image/jpeg", 0.82);
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();

    image.onerror = () => reject(new Error("Image load failed."));
    image.onload = () => resolve(image);
    image.src = src;
  });
}
