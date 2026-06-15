import "server-only";

import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";

type AccountIdentity = {
  email: string;
  role: string;
};

export function isAdminAccount(account: AccountIdentity) {
  const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

  return (
    account.role === "admin" ||
    Boolean(
      configuredAdminEmail &&
        account.email.toLowerCase() === configuredAdminEmail,
    )
  );
}

export async function requireAdmin() {
  const session = await requireUser();

  if (!isAdminAccount(session)) {
    notFound();
  }

  return session;
}
