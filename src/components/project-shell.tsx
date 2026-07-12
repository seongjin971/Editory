"use client";

import { ArrowLeft, PanelLeft, PanelLeftClose } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { WorkspaceNav } from "@/components/workspace-nav";

const COLLAPSED_SIDEBAR_WIDTH = 76;
const MAX_WRITING_SIDEBAR_WIDTH = 320;
const LABEL_VISIBLE_WIDTH = 176;
const DEFAULT_EXPANDED_SIDEBAR_WIDTH = 220;

// 쓰기 페이지의 몰입/도구 모드가 좌측 네비를 레일로 접거나 펼 때 쓰는 이벤트.
export const SIDEBAR_COLLAPSE_EVENT = "editory:sidebar-collapse";

export function ProjectShell({
  children,
  projectId,
  title,
}: {
  children: React.ReactNode;
  projectId: string;
  title: string;
}) {
  const storageKey = `editory:project-sidebar-width:${projectId}`;
  const [sidebarWidth, setSidebarWidth] = useState(COLLAPSED_SIDEBAR_WIDTH);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const sidebarResizeHandleRef = useRef<HTMLDivElement | null>(null);
  const sidebarWidthRef = useRef(sidebarWidth);
  const expandedWidthRef = useRef(DEFAULT_EXPANDED_SIDEBAR_WIDTH);
  const sidebarDragCleanupRef = useRef<(() => void) | null>(null);
  const storageReadyRef = useRef(false);
  const expandedWritingNav = sidebarWidth >= LABEL_VISIBLE_WIDTH;

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      const savedWidth = window.localStorage.getItem(storageKey);

      if (savedWidth) {
        setSidebarWidth(clampSidebarWidth(Number(savedWidth)));
      }

      storageReadyRef.current = true;
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [storageKey]);

  useEffect(() => {
    if (!storageReadyRef.current) {
      return;
    }

    window.localStorage.setItem(storageKey, String(Math.round(sidebarWidth)));
  }, [sidebarWidth, storageKey]);

  useEffect(() => {
    sidebarWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  useEffect(() => {
    return () => {
      sidebarDragCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    function handleCollapseEvent(event: Event) {
      const detail = (event as CustomEvent<{ collapsed?: boolean; hidden?: boolean }>)
        .detail;
      const collapsed = Boolean(detail?.collapsed);
      const hidden = Boolean(detail?.hidden);

      if (sidebarWidthRef.current > COLLAPSED_SIDEBAR_WIDTH) {
        expandedWidthRef.current = sidebarWidthRef.current;
      }

      setSidebarHidden(hidden);

      if (hidden) {
        setSidebarWidth(0);
        return;
      }

      if (collapsed) {
        setSidebarWidth(COLLAPSED_SIDEBAR_WIDTH);
        return;
      }

      setSidebarWidth(clampSidebarWidth(expandedWidthRef.current));
    }

    window.addEventListener(SIDEBAR_COLLAPSE_EVENT, handleCollapseEvent);

    return () => {
      window.removeEventListener(SIDEBAR_COLLAPSE_EVENT, handleCollapseEvent);
    };
  }, []);

  function toggleSidebar() {
    if (expandedWritingNav) {
      if (sidebarWidthRef.current > COLLAPSED_SIDEBAR_WIDTH) {
        expandedWidthRef.current = sidebarWidthRef.current;
      }

      setSidebarWidth(COLLAPSED_SIDEBAR_WIDTH);
      return;
    }

    setSidebarWidth(
      clampSidebarWidth(
        Math.max(expandedWidthRef.current, DEFAULT_EXPANDED_SIDEBAR_WIDTH),
      ),
    );
  }

  useEffect(() => {
    const handle = sidebarResizeHandleRef.current;

    if (!handle) {
      return;
    }

    function start(event: Event) {
      const startX = readClientX(event);

      if (startX === null || sidebarDragCleanupRef.current) {
        return;
      }

      const dragStartX = startX;
      event.preventDefault();
      setIsResizing(true);

      const startWidth = sidebarWidthRef.current;
      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      function move(moveEvent: Event) {
        const clientX = readClientX(moveEvent);

        if (clientX === null) {
          return;
        }

        moveEvent.preventDefault();
        setSidebarWidth(clampSidebarWidth(startWidth + clientX - dragStartX));
      }

      function stop() {
        setIsResizing(false);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
        window.removeEventListener("mousemove", move);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("touchmove", move);
        window.removeEventListener("mouseup", stop);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        window.removeEventListener("touchend", stop);
        window.removeEventListener("touchcancel", stop);
        sidebarDragCleanupRef.current = null;
      }

      window.addEventListener("mousemove", move);
      window.addEventListener("pointermove", move);
      window.addEventListener("touchmove", move, { passive: false });
      window.addEventListener("mouseup", stop);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
      window.addEventListener("touchend", stop);
      window.addEventListener("touchcancel", stop);
      sidebarDragCleanupRef.current = stop;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
        return;
      }

      event.preventDefault();
      const step = event.key === "ArrowRight" ? 16 : -16;
      setSidebarWidth((current) => clampSidebarWidth(current + step));
    }

    handle.addEventListener("mousedown", start);
    handle.addEventListener("pointerdown", start);
    handle.addEventListener("touchstart", start, { passive: false });
    handle.addEventListener("keydown", handleKeyDown);

    return () => {
      sidebarDragCleanupRef.current?.();
      handle.removeEventListener("mousedown", start);
      handle.removeEventListener("pointerdown", start);
      handle.removeEventListener("touchstart", start);
      handle.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <div
        className="mx-auto grid w-full max-w-[1760px] gap-4 px-4 py-4 md:grid-cols-[var(--project-sidebar-width)_minmax(0,1fr)] md:px-6 md:transition-[grid-template-columns] md:duration-300 md:ease-in-out"
        style={
          {
            "--project-sidebar-width": `${sidebarWidth}px`,
          } as React.CSSProperties
        }
      >
        <aside
          className={clsx(
            "relative min-w-0 overflow-hidden rounded-lg border bg-[#f9faf8] transition-[padding,border-color,opacity] duration-300 ease-in-out md:sticky md:top-4 md:flex md:h-[calc(100vh-32px)] md:flex-col",
            sidebarHidden
              ? "hidden border-transparent p-0 opacity-0 md:flex"
              : "border-[var(--line)] p-2 pr-3",
          )}
        >
          <button
            aria-expanded={expandedWritingNav}
            className={clsx(
              "hidden h-10 items-center gap-2 rounded-md text-sm font-semibold text-[#58615c] transition hover:bg-white hover:text-[#25302b] md:inline-flex",
              expandedWritingNav ? "self-start px-2" : "w-10 justify-center self-center",
            )}
            onClick={toggleSidebar}
            title={expandedWritingNav ? "메뉴 접기" : "메뉴 펼치기"}
            type="button"
          >
            {expandedWritingNav ? (
              <PanelLeftClose aria-hidden="true" className="h-4 w-4" />
            ) : (
              <PanelLeft aria-hidden="true" className="h-4 w-4" />
            )}
            <span className="sr-only">
              {expandedWritingNav ? "메뉴 접기" : "메뉴 펼치기"}
            </span>
          </button>

          <div
            className={clsx(
              "border-b border-[var(--line)] pb-4 md:mt-3",
              !expandedWritingNav && "md:hidden",
            )}
          >
            <p className="text-xs font-bold text-[var(--accent)]">Editory</p>
            <h1 className="mt-2 line-clamp-2 text-xl font-bold text-[#1d2320]">
              {title}
            </h1>
          </div>

          <div className="mt-3 md:hidden">
            <WorkspaceNav projectId={projectId} />
          </div>
          <div className="mt-3 hidden md:block md:min-h-0 md:flex-1 md:overflow-y-auto">
            <WorkspaceNav compact={!expandedWritingNav} projectId={projectId} />
          </div>

          {/* 대시보드 복귀 — 네비 맨 아래(전역 설정 밑)로 이동 */}
          <div
            className={clsx(
              "mt-4 border-t border-[var(--line)] pt-2 md:mt-auto",
              !expandedWritingNav && "md:flex md:justify-center",
            )}
          >
            <Link
              className={clsx(
                "inline-flex h-10 items-center gap-2 rounded-md text-sm font-semibold text-[#58615c] transition hover:bg-white hover:text-[#25302b]",
                expandedWritingNav ? "px-2" : "md:w-10 md:justify-center",
              )}
              href="/dashboard"
              title="프로젝트 목록으로"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              <span className={!expandedWritingNav ? "md:sr-only" : ""}>
                프로젝트
              </span>
            </Link>
          </div>

          <div
            aria-label="사이드바 폭 조절"
            aria-orientation="vertical"
            aria-valuemax={MAX_WRITING_SIDEBAR_WIDTH}
            aria-valuemin={COLLAPSED_SIDEBAR_WIDTH}
            className={clsx(
              "absolute right-0 top-0 hidden h-full w-5 translate-x-1/2 touch-none select-none cursor-col-resize items-center justify-center",
              !sidebarHidden && "md:flex",
              isResizing && "bg-[#d9e7e4]/60",
            )}
            ref={sidebarResizeHandleRef}
            role="separator"
            tabIndex={0}
            title="드래그해서 메뉴 폭 조절"
          >
            <span className="h-12 w-1 rounded-full bg-[#c3cec8]" />
          </div>
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}

function clampSidebarWidth(width: number) {
  if (!Number.isFinite(width)) {
    return COLLAPSED_SIDEBAR_WIDTH;
  }

  return Math.min(
    MAX_WRITING_SIDEBAR_WIDTH,
    Math.max(COLLAPSED_SIDEBAR_WIDTH, width),
  );
}

function readClientX(event: Event) {
  if ("touches" in event) {
    const touchEvent = event as TouchEvent;
    return (
      touchEvent.touches[0]?.clientX ??
      touchEvent.changedTouches[0]?.clientX ??
      null
    );
  }

  if ("clientX" in event && typeof event.clientX === "number") {
    return event.clientX;
  }

  return null;
}
