"use client";

import { UserPlus } from "lucide-react";
import { useActionState } from "react";
import {
  MAX_EMAIL_LENGTH,
  MAX_INVITE_CODE_LENGTH,
  MAX_PASSWORD_LENGTH,
  MIN_INVITE_CODE_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/lib/password-policy";
import { signupAction, type SignupState } from "./actions";

const initialState: SignupState = { error: "" };

export function SignupForm({ nextPath }: { nextPath: string }) {
  const [state, formAction, pending] = useActionState(signupAction, initialState);

  return (
    <form action={formAction} className="mt-8 space-y-4">
      <input name="next" type="hidden" value={nextPath} />
      <label className="block">
        <span className="text-sm font-bold text-[#34413b]">이메일</span>
        <input
          autoComplete="email"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          maxLength={MAX_EMAIL_LENGTH}
          name="email"
          placeholder="tester@example.com"
          type="email"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-[#34413b]">비밀번호</span>
        <input
          autoComplete="new-password"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          maxLength={MAX_PASSWORD_LENGTH}
          minLength={MIN_PASSWORD_LENGTH}
          name="password"
          placeholder={`${MIN_PASSWORD_LENGTH}자 이상`}
          type="password"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-[#34413b]">비밀번호 확인</span>
        <input
          autoComplete="new-password"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          maxLength={MAX_PASSWORD_LENGTH}
          minLength={MIN_PASSWORD_LENGTH}
          name="passwordConfirm"
          type="password"
        />
      </label>
      <label className="block">
        <span className="text-sm font-bold text-[#34413b]">초대 코드</span>
        <input
          autoComplete="off"
          className="mt-2 h-11 w-full rounded-md border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)]"
          maxLength={MAX_INVITE_CODE_LENGTH}
          minLength={MIN_INVITE_CODE_LENGTH}
          name="inviteCode"
          type="text"
        />
      </label>
      {state.error ? (
        <p className="rounded-md border border-[#e2b9b9] bg-[#fff5f5] px-3 py-2 text-sm font-semibold text-[var(--danger)]">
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
