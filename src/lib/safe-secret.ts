import { timingSafeEqual } from "node:crypto";

export function safeSecretEquals(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");

  if (actualBytes.length !== expectedBytes.length) {
    const padded = Buffer.alloc(expectedBytes.length);
    actualBytes.copy(padded, 0, 0, Math.min(actualBytes.length, padded.length));
    timingSafeEqual(padded, expectedBytes);
    return false;
  }

  return timingSafeEqual(actualBytes, expectedBytes);
}
