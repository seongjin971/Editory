"use server";

import { redirect } from "next/navigation";
import { clearSessionCookie, getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function logoutAction() {
  const session = await getCurrentSession();

  if (session) {
    await prisma.user.updateMany({
      where: { id: session.sub, sessionVersion: session.ver },
      data: { sessionVersion: { increment: 1 } },
    });
  }

  await clearSessionCookie();
  redirect("/login");
}
