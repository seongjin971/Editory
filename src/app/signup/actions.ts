"use server";

import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkAuthRateLimit } from "@/lib/rate-limit";

export type SignupState = {
  error: string;
};

const SignupSchema = z
  .object({
    email: z.string().trim().email(),
    inviteCode: z.string().min(1),
    next: z.string().optional(),
    password: z.string().min(8),
    passwordConfirm: z.string().min(8),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "비밀번호가 일치하지 않습니다.",
    path: ["passwordConfirm"],
  });

export async function signupAction(
  _state: SignupState,
  formData: FormData,
): Promise<SignupState> {
  const parsed = SignupSchema.safeParse({
    email: formData.get("email"),
    inviteCode: formData.get("inviteCode"),
    next: formData.get("next"),
    password: formData.get("password"),
    passwordConfirm: formData.get("passwordConfirm"),
  });

  if (!parsed.success) {
    const passwordMismatch = parsed.error.issues.some(
      (issue) => issue.message === "비밀번호가 일치하지 않습니다.",
    );

    return {
      error: passwordMismatch
        ? "비밀번호가 일치하지 않습니다."
        : "이메일과 8자 이상의 비밀번호를 확인해 주세요.",
    };
  }

  const rateLimit = await checkAuthRateLimit("signup", parsed.data.email);

  if (rateLimit.limited) {
    return { error: "잠시 후 다시 시도해 주세요." };
  }

  const configuredInviteCode = process.env.TESTER_SIGNUP_INVITE_CODE;

  if (!configuredInviteCode) {
    return { error: "회원가입이 아직 준비되지 않았습니다." };
  }

  if (parsed.data.inviteCode !== configuredInviteCode) {
    return { error: "초대 코드를 확인해 주세요." };
  }

  const email = parsed.data.email.toLowerCase();
  const existingUser = await prisma.user.findUnique({ where: { email } });

  if (existingUser) {
    return { error: "이미 가입된 이메일입니다. 로그인해 주세요." };
  }

  let user;

  try {
    user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(parsed.data.password, 12),
        role: "tester",
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { error: "이미 가입된 이메일입니다. 로그인해 주세요." };
    }

    throw error;
  }

  await setSessionCookie(user);
  redirect(getSafeNextPath(parsed.data.next));
}

function getSafeNextPath(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/";
  }

  return value;
}
