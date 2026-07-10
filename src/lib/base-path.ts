export function normalizeBasePath(value: string | undefined) {
  const trimmed = value?.trim();

  if (!trimmed || trimmed === "/") {
    return "";
  }

  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;

  return withLeadingSlash.replace(/\/+$/u, "");
}

const deploymentBasePath = normalizeBasePath(
  process.env.NEXT_PUBLIC_BASE_PATH,
);

export function withBasePath(path: string) {
  const internalPath = path.startsWith("/") ? path : `/${path}`;

  if (!deploymentBasePath) {
    return internalPath;
  }

  return internalPath === "/"
    ? deploymentBasePath
    : `${deploymentBasePath}${internalPath}`;
}
