import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const getOwnedProject = cache(async function getOwnedProject(
  projectId: string,
) {
  const user = await requireUser();

  return prisma.project.findFirst({
    where: {
      deletedAt: null,
      id: projectId,
      ownerId: user.sub,
    },
    select: {
      createdAt: true,
      description: true,
      genre: true,
      id: true,
      ownerId: true,
      targetAudience: true,
      title: true,
      updatedAt: true,
    },
  });
});

export async function requireOwnedProject(projectId: string) {
  const project = await getOwnedProject(projectId);

  if (!project) {
    notFound();
  }

  return project;
}
