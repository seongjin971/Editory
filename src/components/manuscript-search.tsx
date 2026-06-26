"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { searchManuscripts } from "@/app/actions";

type SearchResult = {
  chapterNumber: number;
  manuscriptId: string;
  occurrences: number;
  snippet: string;
  title: string;
};

export function ManuscriptSearch({ projectId }: { projectId: string }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();

    if (!trimmed) {
      setResults(null);
      return;
    }

    setBusy(true);

    try {
      setResults(await searchManuscripts({ projectId, query: trimmed }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-4">
      <form className="flex gap-2" onSubmit={handleSearch}>
        <input
          className="h-10 flex-1 rounded-md border border-[var(--line)] px-3 text-sm"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="원고 전체에서 인물명·용어 검색"
          value={query}
        />
        <button
          className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
          disabled={busy}
          type="submit"
        >
          <Search aria-hidden="true" className="h-4 w-4" />
          {busy ? "검색 중" : "검색"}
        </button>
      </form>

      {results !== null ? (
        results.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">검색 결과가 없습니다.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {results.map((result) => (
              <li key={result.manuscriptId}>
                <Link
                  className="block rounded-md border border-[var(--line)] p-3 hover:border-[var(--accent)]"
                  href={`/projects/${projectId}/write?manuscriptId=${result.manuscriptId}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold">
                      {result.chapterNumber}. {result.title}
                    </span>
                    <span className="text-xs font-semibold text-[var(--muted)]">
                      {result.occurrences}회
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
                    {result.snippet}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
