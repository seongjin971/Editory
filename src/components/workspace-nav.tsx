"use client";

import {
  BarChart3,
  FileText,
  Globe2,
  PencilLine,
  Settings,
  Share2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type ActiveIndicator = {
  height: number;
  left: number;
  top: number;
  visible: boolean;
  width: number;
};

const navGroups = [
  {
    title: "쓰기/설계",
    links: [
      { label: "쓰기", href: "/write", icon: PencilLine },
      { label: "인물 설계", href: "/characters", icon: Users },
      { label: "인물 관계도", href: "/relationships", icon: Share2 },
    ],
  },
  {
    title: "AI 분석",
    links: [{ label: "분석 리포트", href: "/analysis", icon: BarChart3 }],
  },
  {
    title: "관리",
    links: [
      // 개요는 원고 페이지로 흡수됨 (지표·최근 분석 요약 포함).
      { label: "원고", href: "/manuscripts", icon: FileText },
      { label: "프로젝트 설정", href: "/settings", icon: Settings },
      { label: "전역 설정", href: "/settings", global: true, icon: Globe2 },
    ],
  },
] as const;

export function WorkspaceNav({
  compact = false,
  projectId,
}: {
  compact?: boolean;
  projectId: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const base = `/projects/${projectId}`;
  const navRef = useRef<HTMLElement | null>(null);
  const linkRefsRef = useRef(new Map<string, HTMLAnchorElement>());
  const prefetchedLinksRef = useRef(new Set<string>());
  const [activeIndicator, setActiveIndicator] = useState<ActiveIndicator>({
    height: 0,
    left: 0,
    top: 0,
    visible: false,
    width: 0,
  });
  const [pendingLink, setPendingLink] = useState<{
    fromPathname: string;
    href: string;
  } | null>(null);
  const linksByGroup = useMemo(
    () =>
      navGroups.map((group) => ({
        ...group,
        links: group.links.map((link) => {
          const href =
            "global" in link && link.global
              ? `${link.href}?returnTo=${encodeURIComponent(pathname)}`
              : `${base}${link.href}`;
          const active =
            "global" in link && link.global
              ? pathname === link.href || pathname.startsWith(`${link.href}/`)
              : pathname === href || pathname.startsWith(`${href}/`);

          return {
            ...link,
            active,
            href,
          };
        }),
      })),
    [base, pathname],
  );
  const activeHref = useMemo(() => {
    const pendingHref =
      pendingLink?.fromPathname === pathname ? pendingLink.href : null;

    if (pendingHref) {
      return pendingHref;
    }

    for (const group of linksByGroup) {
      const activeLink = group.links.find((link) => link.active);
      if (activeLink) {
        return activeLink.href;
      }
    }

    return null;
  }, [linksByGroup, pathname, pendingLink]);
  const updateActiveIndicator = useCallback(() => {
    const nav = navRef.current;
    const target = activeHref ? linkRefsRef.current.get(activeHref) : null;

    if (!nav || !target) {
      setActiveIndicator((current) =>
        current.visible ? { ...current, visible: false } : current,
      );
      return;
    }

    const navRect = nav.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    setActiveIndicator({
      height: targetRect.height,
      left: targetRect.left - navRect.left + nav.scrollLeft,
      top: targetRect.top - navRect.top + nav.scrollTop,
      visible: true,
      width: targetRect.width,
    });
  }, [activeHref]);
  const prefetchLink = useCallback(
    (href: string, global?: boolean) => {
      if (global || prefetchedLinksRef.current.has(href)) {
        return;
      }

      prefetchedLinksRef.current.add(href);
      router.prefetch(href);
    },
    [router],
  );

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      for (const group of linksByGroup) {
        for (const link of group.links) {
          prefetchLink(link.href, "global" in link && link.global);
        }
      }
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [linksByGroup, prefetchLink]);

  useLayoutEffect(() => {
    updateActiveIndicator();

    const nav = navRef.current;
    const target = activeHref ? linkRefsRef.current.get(activeHref) : null;
    const observer = new ResizeObserver(updateActiveIndicator);

    if (nav) {
      observer.observe(nav);
    }
    if (target) {
      observer.observe(target);
    }
    window.addEventListener("resize", updateActiveIndicator);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateActiveIndicator);
    };
  }, [activeHref, compact, updateActiveIndicator]);

  return (
    <nav
      className={clsx(
        "relative flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible",
        compact && "items-center",
      )}
      ref={navRef}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-0 rounded-md bg-[#d9e7e4] transition-[transform,width,height,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          height: activeIndicator.height,
          opacity: activeIndicator.visible ? 1 : 0,
          transform: `translate3d(${activeIndicator.left}px, ${activeIndicator.top}px, 0)`,
          width: activeIndicator.width,
        }}
      />
      {linksByGroup.map((group, groupIndex) => (
        <Fragment key={group.title}>
          {!compact ? (
            <p
              className={clsx(
                "hidden px-3 text-[11px] font-bold uppercase tracking-wide text-[#7b8580] lg:block",
                groupIndex === 0 ? "pt-0" : "pt-3",
              )}
            >
              {group.title}
            </p>
          ) : groupIndex > 0 ? (
            <span
              aria-hidden="true"
              className="hidden h-px w-7 bg-[var(--line)] lg:block"
            />
          ) : null}

          {group.links.map((link) => {
            const Icon = link.icon;
            const isPending =
              pendingLink?.href === link.href &&
              pendingLink.fromPathname === pathname &&
              !link.active;
            const isHighlighted = link.href === activeHref;
            const prefetch = () => prefetchLink(link.href, "global" in link && link.global);

            return (
              <Link
                aria-busy={isPending || undefined}
                aria-current={link.active ? "page" : undefined}
                className={clsx(
                  "group relative z-10 inline-flex shrink-0 items-center gap-2 rounded-md text-sm font-medium transition-[color,transform] duration-200 motion-reduce:transition-none",
                  compact ? "h-10 w-10 justify-center px-0 py-0" : "px-3 py-2",
                  isHighlighted
                    ? "text-[#133f42]"
                    : "text-[#58615c] hover:bg-white hover:text-[#25302b]",
                )}
                href={link.href}
                key={link.href}
                onClick={() => {
                  if (!link.active) {
                    setPendingLink({
                      fromPathname: pathname,
                      href: link.href,
                    });
                  }
                }}
                onFocus={prefetch}
                onMouseEnter={prefetch}
                onPointerDown={prefetch}
                onTouchStart={prefetch}
                prefetch
                ref={(node) => {
                  if (node) {
                    linkRefsRef.current.set(link.href, node);
                  } else {
                    linkRefsRef.current.delete(link.href);
                  }
                }}
                title={link.label}
              >
                <Icon
                  aria-hidden="true"
                  className={clsx(
                    "h-4 w-4 transition-transform duration-200 motion-reduce:transition-none",
                    isHighlighted
                      ? "scale-110"
                      : "group-hover:scale-105",
                  )}
                />
                <span
                  className={clsx(
                    compact ? "sr-only" : "transition-transform duration-200 motion-reduce:transition-none",
                    !compact && isHighlighted && "translate-x-0.5",
                  )}
                >
                  {link.label}
                </span>
                {isPending ? (
                  <span
                    aria-hidden="true"
                    className={clsx(
                      "absolute top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[var(--accent)] opacity-0",
                      "animate-pulse [animation-delay:120ms] [animation-fill-mode:forwards] motion-reduce:animate-none motion-reduce:opacity-40",
                      compact ? "right-1" : "right-2",
                    )}
                  />
                ) : null}
              </Link>
            );
          })}
        </Fragment>
      ))}
    </nav>
  );
}
