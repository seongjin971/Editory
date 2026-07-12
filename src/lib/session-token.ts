export const SESSION_COOKIE_NAME = "editory_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export type SessionPayload = {
  email: string;
  exp: number;
  role: string;
  sub: string;
  ver: number;
};

const encoder = new TextEncoder();

export async function createSessionToken(
  payload: Omit<SessionPayload, "exp">,
  maxAgeSeconds = SESSION_MAX_AGE_SECONDS,
) {
  const sessionPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + maxAgeSeconds,
  };
  const payloadText = JSON.stringify(sessionPayload);
  const payloadPart = base64UrlEncode(encoder.encode(payloadText));
  const signature = await sign(payloadPart);

  return `${payloadPart}.${signature}`;
}

export async function verifySessionToken(token: string | undefined | null) {
  if (!token || token.length > 4_096) {
    return null;
  }

  const tokenParts = token.split(".");

  if (tokenParts.length !== 2) {
    return null;
  }

  const [payloadPart, signaturePart] = tokenParts;

  if (!payloadPart || !signaturePart || signaturePart.length !== 43) {
    return null;
  }

  try {
    const valid = await verify(payloadPart, signaturePart);

    if (!valid) {
      return null;
    }

    const payload: unknown = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(payloadPart)),
    );

    if (
      !payload ||
      typeof payload !== "object" ||
      !("sub" in payload) ||
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      payload.sub.length > 200 ||
      !("email" in payload) ||
      typeof payload.email !== "string" ||
      payload.email.length === 0 ||
      payload.email.length > 254 ||
      !("role" in payload) ||
      typeof payload.role !== "string" ||
      payload.role.length === 0 ||
      payload.role.length > 40 ||
      !("ver" in payload) ||
      !Number.isInteger(payload.ver) ||
      typeof payload.ver !== "number" ||
      payload.ver < 1 ||
      !("exp" in payload) ||
      typeof payload.exp !== "number" ||
      !Number.isInteger(payload.exp) ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return payload as SessionPayload;
  } catch {
    return null;
  }
}

async function sign(payloadPart: string) {
  const key = await getSigningKey();
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payloadPart),
  );

  return base64UrlEncode(new Uint8Array(signature));
}

async function verify(payloadPart: string, signaturePart: string) {
  const key = await getSigningKey();

  return crypto.subtle.verify(
    "HMAC",
    key,
    base64UrlDecode(signaturePart),
    encoder.encode(payloadPart),
  );
}

async function getSigningKey() {
  const secret = process.env.SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  }

  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign", "verify"],
  );
}

function base64UrlEncode(bytes: Uint8Array) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function base64UrlDecode(value: string) {
  if (!/^[a-z0-9_-]+$/iu.test(value) || value.length % 4 === 1) {
    throw new Error("Invalid base64url value.");
  }

  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(
    Math.ceil(value.length / 4) * 4,
    "=",
  );
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  if (base64UrlEncode(bytes) !== value) {
    throw new Error("Non-canonical base64url value.");
  }

  return bytes;
}
