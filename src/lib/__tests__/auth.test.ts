// @vitest-environment node
import { test, expect, vi, beforeEach } from "vitest";
import { SignJWT } from "jose";

// Mock server-only so it doesn't throw outside Next.js
vi.mock("server-only", () => ({}));

// Mock next/headers for createSession / getSession / deleteSession
const mockCookiesGet = vi.fn();
const mockCookiesSet = vi.fn();
const mockCookiesDelete = vi.fn();
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: mockCookiesGet,
    set: mockCookiesSet,
    delete: mockCookiesDelete,
  })),
}));

import { createSession, getSession, deleteSession, verifySession } from "@/lib/auth";
import { NextRequest } from "next/server";

const JWT_SECRET = new TextEncoder().encode("development-secret-key");
const COOKIE_NAME = "auth-token";

async function makeToken(payload: object, expiresIn = "7d") {
  return new SignJWT(payload as any)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime(expiresIn)
    .setIssuedAt()
    .sign(JWT_SECRET);
}

beforeEach(() => {
  vi.clearAllMocks();
});

// createSession

test("createSession sets an httpOnly cookie", async () => {
  await createSession("user-1", "user@example.com");

  expect(mockCookiesSet).toHaveBeenCalledWith(
    COOKIE_NAME,
    expect.any(String),
    expect.objectContaining({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    })
  );
});

test("createSession encodes userId and email in the token", async () => {
  await createSession("user-abc", "hello@test.com");

  const [[, token]] = mockCookiesSet.mock.calls;
  const { jwtVerify } = await import("jose");
  const { payload } = await jwtVerify(token, JWT_SECRET);

  expect(payload.userId).toBe("user-abc");
  expect(payload.email).toBe("hello@test.com");
});

// getSession

test("getSession returns null when cookie is absent", async () => {
  mockCookiesGet.mockReturnValue(undefined);

  const session = await getSession();

  expect(session).toBeNull();
});

test("getSession returns the session payload for a valid token", async () => {
  const token = await makeToken({ userId: "u1", email: "a@b.com", expiresAt: new Date() });
  mockCookiesGet.mockReturnValue({ value: token });

  const session = await getSession();

  expect(session?.userId).toBe("u1");
  expect(session?.email).toBe("a@b.com");
});

test("getSession returns null for an expired token", async () => {
  const token = await makeToken({ userId: "u1", email: "a@b.com" }, "-1s");
  mockCookiesGet.mockReturnValue({ value: token });

  const session = await getSession();

  expect(session).toBeNull();
});

test("getSession returns null for a tampered token", async () => {
  mockCookiesGet.mockReturnValue({ value: "not.a.valid.jwt" });

  const session = await getSession();

  expect(session).toBeNull();
});

// deleteSession

test("deleteSession removes the auth cookie", async () => {
  await deleteSession();

  expect(mockCookiesDelete).toHaveBeenCalledWith(COOKIE_NAME);
});

// verifySession (uses NextRequest — no next/headers dependency)

test("verifySession returns null when cookie is absent from request", async () => {
  const req = new NextRequest("http://localhost/");

  const session = await verifySession(req);

  expect(session).toBeNull();
});

test("verifySession returns session for a valid token in request cookie", async () => {
  const token = await makeToken({ userId: "u2", email: "x@y.com", expiresAt: new Date() });
  const req = new NextRequest("http://localhost/", {
    headers: { cookie: `${COOKIE_NAME}=${token}` },
  });

  const session = await verifySession(req);

  expect(session?.userId).toBe("u2");
  expect(session?.email).toBe("x@y.com");
});

test("verifySession returns null for an expired token in request", async () => {
  const token = await makeToken({ userId: "u2", email: "x@y.com" }, "-1s");
  const req = new NextRequest("http://localhost/", {
    headers: { cookie: `${COOKIE_NAME}=${token}` },
  });

  const session = await verifySession(req);

  expect(session).toBeNull();
});

test("verifySession returns null for a malformed token in request", async () => {
  const req = new NextRequest("http://localhost/", {
    headers: { cookie: `${COOKIE_NAME}=garbage-token` },
  });

  const session = await verifySession(req);

  expect(session).toBeNull();
});

test("verifySession ignores unrelated cookies", async () => {
  const req = new NextRequest("http://localhost/", {
    headers: { cookie: "other_cookie=value; another=123" },
  });

  const session = await verifySession(req);

  expect(session).toBeNull();
});
