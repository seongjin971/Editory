"use server";

import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isAdminAccount, requireAdmin } from "@/lib/admin-auth";
import {
  MAX_EMAIL_LENGTH,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  isAcceptablePassword,
} from "@/lib/password-policy";
import { prisma } from "@/lib/prisma";

export type AdminActionState = {
  error: string;
  success: string;
};

const AccountSchema = z.object({
  email: z.string().trim().max(MAX_EMAIL_LENGTH).email(),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH)
    .max(MAX_PASSWORD_LENGTH)
    .refine(isAcceptablePassword),
});

const PasswordSchema = z.object({
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH)
    .max(MAX_PASSWORD_LENGTH)
    .refine(isAcceptablePassword),
  userId: z.string().min(1).max(200),
});

export async function createTesterAccount(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireAdmin();
  const parsed = AccountSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return {
      error: `이메일과 ${MIN_PASSWORD_LENGTH}자 이상의 임시 비밀번호를 확인해 주세요.`,
      success: "",
    };
  }

  const email = parsed.data.email.toLowerCase();

  try {
    await prisma.user.create({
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
      return { error: "이미 등록된 이메일입니다.", success: "" };
    }

    throw error;
  }

  revalidatePath("/admin");
  return { error: "", success: `${email} 계정을 만들었습니다.` };
}

export async function resetUserPassword(
  _state: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  await requireAdmin();
  const parsed = PasswordSchema.safeParse({
    password: formData.get("password"),
    userId: formData.get("userId"),
  });

  if (!parsed.success) {
    return {
      error: `${MIN_PASSWORD_LENGTH}자 이상의 새 비밀번호를 입력해 주세요.`,
      success: "",
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
    select: { email: true, id: true },
  });

  if (!user) {
    return { error: "계정을 찾을 수 없습니다.", success: "" };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(parsed.data.password, 12),
      sessionVersion: { increment: 1 },
    },
  });

  return {
    error: "",
    success: `${user.email}의 비밀번호를 재설정했습니다.`,
  };
}

export async function deleteTesterAccount(formData: FormData) {
  const admin = await requireAdmin();
  const userId = z.string().min(1).max(200).safeParse(formData.get("userId"));

  if (!userId.success) {
    return;
  }

  const target = await prisma.user.findUnique({
    where: { id: userId.data },
    select: {
      email: true,
      id: true,
      role: true,
    },
  });

  if (
    !target ||
    target.id === admin.sub ||
    isAdminAccount(target)
  ) {
    return;
  }

  await prisma.user.delete({ where: { id: target.id } });
  revalidatePath("/admin");
}
