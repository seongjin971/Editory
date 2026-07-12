import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  getSafeNextPath,
  getSafeSameOriginPath,
} from "../src/lib/navigation";
import { isAcceptablePassword } from "../src/lib/password-policy";
import {
  createSessionToken,
  verifySessionToken,
} from "../src/lib/session-token";

const originalSessionSecret = process.env.SESSION_SECRET;

before(() => {
  process.env.SESSION_SECRET = "security-test-session-secret-at-least-32-characters";
});

after(() => {
  if (originalSessionSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSessionSecret;
  }
});

describe("safe post-auth navigation", () => {
  it("keeps same-origin paths and their query/hash", () => {
    assert.equal(
      getSafeNextPath("/projects/abc/write?mode=focus#editor"),
      "/projects/abc/write?mode=focus#editor",
    );
  });

  it("rejects absolute, protocol-relative, backslash, and control-character URLs", () => {
    for (const unsafe of [
      "https://attacker.example/",
      "//attacker.example/",
      "/\\attacker.example/",
      "/projects\n/abc",
    ]) {
      assert.equal(getSafeNextPath(unsafe), "/", unsafe);
      assert.equal(getSafeSameOriginPath(unsafe), null, unsafe);
    }
  });

  it("rejects oversized redirect values", () => {
    assert.equal(getSafeNextPath(`/${"a".repeat(2_048)}`), "/");
  });
});

describe("password policy", () => {
  it("enforces length and bcrypt's 72-byte UTF-8 boundary", () => {
    assert.equal(isAcceptablePassword("short-value"), false);
    assert.equal(isAcceptablePassword("a".repeat(12)), true);
    assert.equal(isAcceptablePassword("a".repeat(72)), true);
    assert.equal(isAcceptablePassword("a".repeat(73)), false);
    assert.equal(isAcceptablePassword("가".repeat(24)), true);
    assert.equal(isAcceptablePassword("가".repeat(25)), false);
  });
});

describe("session token validation", () => {
  it("round-trips a valid signed session", async () => {
    const token = await createSessionToken({
      email: "tester@example.com",
      role: "tester",
      sub: "user-1",
      ver: 1,
    });

    const payload = await verifySessionToken(token);
    assert.equal(payload?.sub, "user-1");
    assert.equal(payload?.ver, 1);
  });

  it("rejects tampering and non-canonical extra token parts", async () => {
    const token = await createSessionToken({
      email: "tester@example.com",
      role: "tester",
      sub: "user-1",
      ver: 1,
    });

    assert.equal(await verifySessionToken(`${token}.ignored`), null);
    const replacement = token.endsWith("A") ? "B" : "A";
    assert.equal(
      await verifySessionToken(`${token.slice(0, -1)}${replacement}`),
      null,
    );
  });

  it("rejects expired and structurally invalid payloads", async () => {
    const expired = await createSessionToken(
      {
        email: "tester@example.com",
        role: "tester",
        sub: "user-1",
        ver: 1,
      },
      -1,
    );
    const invalidVersion = await createSessionToken({
      email: "tester@example.com",
      role: "tester",
      sub: "user-1",
      ver: 0,
    });

    assert.equal(await verifySessionToken(expired), null);
    assert.equal(await verifySessionToken(invalidVersion), null);
    assert.equal(await verifySessionToken("x".repeat(4_097)), null);
  });
});
