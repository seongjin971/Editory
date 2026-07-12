"use client";

import { KeyRound, Trash2, UserPlus } from "lucide-react";
import { useActionState } from "react";
import {
  createTesterAccount,
  deleteTesterAccount,
  resetUserPassword,
  type AdminActionState,
} from "@/app/admin/actions";
import { SubmitButton } from "@/components/submit-button";
import {
  MAX_EMAIL_LENGTH,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/lib/password-policy";

const initialState: AdminActionState = { error: "", success: "" };

export type ManagedAccount = {
  createdAtLabel: string;
  email: string;
  id: string;
  isAdmin: boolean;
  isCurrent: boolean;
  lastActivityLabel: string;
  projectCount: number;
  todayAnalysisCount: number;
  totalAnalysisCount: number;
};

export function AdminAccountManager({
  accounts,
}: {
  accounts: ManagedAccount[];
}) {
  const [state, formAction, pending] = useActionState(
    createTesterAccount,
    initialState,
  );

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-[var(--line)] bg-[var(--panel)] p-5">
        <div>
          <h2 className="text-base font-bold text-[var(--foreground)]">
            테스터 계정 추가
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            이메일과 임시 비밀번호를 전달하면 바로 로그인할 수 있습니다.
          </p>
        </div>
        <form
          action={formAction}
          className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <label>
            <span className="sr-only">새 계정 이메일</span>
            <input
              autoComplete="off"
              className="field-input"
              maxLength={MAX_EMAIL_LENGTH}
              name="email"
              placeholder="tester@example.com"
              type="email"
            />
          </label>
          <label>
            <span className="sr-only">임시 비밀번호</span>
            <input
              autoComplete="new-password"
              className="field-input"
              maxLength={MAX_PASSWORD_LENGTH}
              minLength={MIN_PASSWORD_LENGTH}
              name="password"
              placeholder={`임시 비밀번호 ${MIN_PASSWORD_LENGTH}자 이상`}
              type="password"
            />
          </label>
          <button
            className="inline-flex h-[42px] items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={pending}
            type="submit"
          >
            <UserPlus aria-hidden="true" className="h-4 w-4" />
            {pending ? "추가 중" : "계정 추가"}
          </button>
        </form>
        <ActionMessage state={state} />
      </section>

      <section className="overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--panel)]">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-[var(--foreground)]">
              계정 목록
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              계정 삭제 시 해당 계정의 프로젝트와 원고도 함께 삭제됩니다.
            </p>
          </div>
          <span className="rounded-full bg-[var(--panel-soft)] px-2.5 py-1 text-xs font-bold text-[var(--muted)]">
            {accounts.length}명
          </span>
        </div>
        <div className="divide-y divide-[var(--line)]">
          {accounts.map((account) => (
            <AccountRow account={account} key={account.id} />
          ))}
        </div>
      </section>
    </div>
  );
}

function AccountRow({ account }: { account: ManagedAccount }) {
  const [state, formAction, pending] = useActionState(
    resetUserPassword,
    initialState,
  );

  return (
    <article className="grid gap-4 px-5 py-4 xl:grid-cols-[minmax(220px,1fr)_minmax(360px,1.4fr)_150px_minmax(280px,1fr)] xl:items-start">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate font-semibold text-[var(--foreground)]">
            {account.email}
          </h3>
          {account.isAdmin ? (
            <span className="rounded-full bg-[var(--panel-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">
              관리자
            </span>
          ) : null}
          {account.isCurrent ? (
            <span className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[11px] font-bold text-[var(--muted)]">
              현재 계정
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-xs text-[var(--muted)]">
          가입 {account.createdAtLabel}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <AccountMetric label="프로젝트" value={`${account.projectCount}개`} />
        <AccountMetric
          label="오늘 분석"
          value={`${account.todayAnalysisCount}회`}
        />
        <AccountMetric
          label="누적 분석"
          value={`${account.totalAnalysisCount}회`}
        />
        <AccountMetric
          label="마지막 활동"
          value={account.lastActivityLabel}
          valueClassName="text-xs leading-5"
        />
      </dl>

      <div>
        {!account.isAdmin && !account.isCurrent ? (
          <form action={deleteTesterAccount}>
            <input name="userId" type="hidden" value={account.id} />
            <SubmitButton
              className="h-9 px-3"
              confirmMessage={`${account.email} 계정을 삭제할까요?\n보유 프로젝트 ${account.projectCount}개와 원고가 함께 삭제되며 되돌릴 수 없습니다.`}
              pendingText="삭제 중"
              variant="danger"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              계정 삭제
            </SubmitButton>
          </form>
        ) : (
          <span className="text-xs font-semibold text-[var(--muted)]">
            삭제할 수 없음
          </span>
        )}
      </div>

      <div>
        <form
          action={formAction}
          className="flex min-w-0 flex-col gap-2 sm:flex-row"
        >
          <input name="userId" type="hidden" value={account.id} />
          <label className="min-w-0 flex-1">
            <span className="sr-only">{account.email} 새 비밀번호</span>
            <input
              autoComplete="new-password"
              className="field-input"
              maxLength={MAX_PASSWORD_LENGTH}
              minLength={MIN_PASSWORD_LENGTH}
              name="password"
              placeholder={`새 비밀번호 ${MIN_PASSWORD_LENGTH}자 이상`}
              type="password"
            />
          </label>
          <button
            className="inline-flex h-[42px] shrink-0 items-center justify-center gap-2 rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--panel-soft)] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={pending}
            type="submit"
          >
            <KeyRound aria-hidden="true" className="h-4 w-4" />
            {pending ? "변경 중" : "비밀번호 변경"}
          </button>
        </form>
        <ActionMessage state={state} />
      </div>
    </article>
  );
}

function AccountMetric({
  label,
  value,
  valueClassName = "text-sm",
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div>
      <dt className="text-xs font-semibold text-[var(--muted)]">{label}</dt>
      <dd
        className={`mt-1 font-bold tabular-nums text-[var(--foreground)] ${valueClassName}`}
      >
        {value}
      </dd>
    </div>
  );
}

function ActionMessage({ state }: { state: AdminActionState }) {
  if (!state.error && !state.success) {
    return null;
  }

  return (
    <p
      className={`mt-3 rounded-md border px-3 py-2 text-sm font-semibold ${
        state.error
          ? "border-[#e2b9b9] bg-[#fff5f5] text-[var(--danger)]"
          : "border-[var(--line)] bg-[var(--panel-soft)] text-[var(--foreground)]"
      }`}
      role="status"
    >
      {state.error || state.success}
    </p>
  );
}
