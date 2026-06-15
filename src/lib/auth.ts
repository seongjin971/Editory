import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  verifySessionToken,
} from "@/lib/session-token";
import { prisma } from "@/lib/prisma";

export async function getCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  return verifySessionToken(token);
}

export const requireUser = cache(async function requireUser() {
  const session = await getCurrentSession();

  if (!session) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.sub },
    select: {
      email: true,
      id: true,
      role: true,
    },
  });

  if (!user) {
    await clearSessionCookie();
    redirect("/login");
  }

  return {
    ...session,
    email: user.email,
    role: user.role,
    sub: user.id,
  };
});

export async function setSessionCookie(user: {
  email: string;
  id: string;
  role: string;
}) {
  const cookieStore = await cookies();
  const token = await createSessionToken({
    email: user.email,
    role: user.role,
    sub: user.id,
  });

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();

  cookieStore.delete(SESSION_COOKIE_NAME);
}

function shouldUseSecureCookie() {
  const explicitValue = process.env.SESSION_COOKIE_SECURE?.toLowerCase();

  if (explicitValue === "true") {
    return true;
  }

  if (explicitValue === "false") {
    return false;
  }

  return process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://") ?? false;
}
