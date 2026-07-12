"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { setSessionCookie } from "@/lib/auth";
import { getSafeNextPath } from "@/lib/navigation";
import {
  MAX_AUTH_NEXT_PATH_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_PASSWORD_LENGTH,
} from "@/lib/password-policy";
import { prisma } from "@/lib/prisma";
import { checkAuthRateLimit } from "@/lib/rate-limit";

export type LoginState = {
  error: string;
};

const LoginSchema = z.object({
  email: z.string().trim().max(MAX_EMAIL_LENGTH).email(),
  next: z.string().max(MAX_AUTH_NEXT_PATH_LENGTH).optional(),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

// Keep unknown-account verification close to the cost of a real bcrypt check.
// The promise starts at module initialization so the first request does not
// reveal whether the supplied account exists through a missing hash operation.
const dummyPasswordHashPromise = bcrypt.hash(
  "editory-nonexistent-account-verification",
  12,
);

export async function loginAction(
  _state: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    next: formData.get("next"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: "이메일과 비밀번호를 확인해 주세요." };
  }

  const rateLimit = await checkAuthRateLimit("login", parsed.data.email);

  if (rateLimit.limited) {
    return { error: "잠시 후 다시 시도해 주세요." };
  }

  const [user, dummyPasswordHash] = await Promise.all([
    prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
    }),
    dummyPasswordHashPromise,
  ]);

  const passwordMatches = await bcrypt.compare(
    parsed.data.password,
    user?.passwordHash ?? dummyPasswordHash,
  );

  if (!user || !passwordMatches) {
    return { error: "이메일과 비밀번호를 확인해 주세요." };
  }

  await setSessionCookie(user);
  redirect(getSafeNextPath(parsed.data.next));
}
