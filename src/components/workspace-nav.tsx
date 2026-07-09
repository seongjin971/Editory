"use client";

import {
  BarChart3,
  FileText,
  Globe2,
  LayoutDashboard,
  PencilLine,
  Settings,
  Share2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";

const navGroups = [
  {
    title: "집필/설계",
    links: [
      { label: "쓰기", href: "/write", icon: PencilLine },
      { label: "개요", href: "", icon: LayoutDashboard },
      { label: "원고", href: "/manuscripts", icon: FileText },
      { label: "캐릭터 설계", href: "/characters", icon: Users },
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
  const prefetchedLinksRef = useRef(new Set<string>());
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
              : link.href === ""
                ? pathname === base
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

  return (
    <nav
      className={clsx(
        "flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible",
        compact && "items-center",
      )}
    >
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
            const prefetch = () => prefetchLink(link.href, "global" in link && link.global);

            return (
              <Link
                aria-busy={isPending || undefined}
                className={clsx(
                  "inline-flex shrink-0 items-center gap-2 rounded-md text-sm font-medium transition",
                  compact ? "h-10 w-10 justify-center px-0 py-0" : "px-3 py-2",
                  link.active || isPending
                    ? "bg-[#d9e7e4] text-[#133f42]"
                    : "text-[#58615c] hover:bg-white hover:text-[#25302b]",
                  isPending && "animate-pulse",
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
                title={link.label}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                <span className={compact ? "sr-only" : ""}>{link.label}</span>
              </Link>
            );
          })}
        </Fragment>
      ))}
    </nav>
  );
}
