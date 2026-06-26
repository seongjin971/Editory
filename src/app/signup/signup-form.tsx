"use client";

import { UserPlus } from "lucide-react";
import { useActionState } from "react";
import { signupAction, type SignupState } from "./actions";

const initialState: SignupState = { error: "" };

export function SignupForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, pending] = useActionState(signupAction, initialState);

  return (
    <form action={formAction} className="mt-8 space-y-4">
      <input name="next" type="hidden" value={nextPath} />
      <label className="block">
        <span className="text-sm font-bold text-[var(--foreground)]">이메일</span>
        <input
          autoComplete="email"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          name="email"
          placeholder="tester@example.com"
          type="email"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-[var(--foreground)]">비밀번호</span>
        <input
          autoComplete="new-password"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          minLength={8}
          name="password"
          placeholder="8자 이상"
          type="password"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-[var(--foreground)]">비밀번호 확인</span>
        <input
          autoComplete="new-password"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          minLength={8}
          name="passwordConfirm"
          type="password"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-[var(--foreground)]">초대 코드</span>
        <input
          autoComplete="off"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          name="inviteCode"
          type="text"
        />
      </label>
      {state.error ? (
        <p className="rounded-md border border-[var(--line)] bg-[var(--danger-soft)] px-3 py-2 text-sm font-semibold text-[var(--danger)]">
          {state.error}
        </p>
      ) : null}
      <button
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        <UserPlus aria-hidden="true" className="h-4 w-4" />
        {pending ? "가입 중" : "회원가입"}
      </button>
    </form>
  );
}
