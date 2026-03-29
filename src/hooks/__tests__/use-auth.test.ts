import { test, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAuth } from "@/hooks/use-auth";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/actions", () => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
}));

vi.mock("@/lib/anon-work-tracker", () => ({
  getAnonWorkData: vi.fn(),
  clearAnonWork: vi.fn(),
}));

vi.mock("@/actions/get-projects", () => ({
  getProjects: vi.fn(),
}));

vi.mock("@/actions/create-project", () => ({
  createProject: vi.fn(),
}));

import { signIn as signInAction, signUp as signUpAction } from "@/actions";
import { getAnonWorkData, clearAnonWork } from "@/lib/anon-work-tracker";
import { getProjects } from "@/actions/get-projects";
import { createProject } from "@/actions/create-project";

beforeEach(() => {
  vi.clearAllMocks();
  (getAnonWorkData as ReturnType<typeof vi.fn>).mockReturnValue(null);
  (getProjects as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  (createProject as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "new-project-id" });
});

// signIn — happy path

test("signIn redirects to existing project when no anon work and projects exist", async () => {
  (signInAction as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true });
  (getProjects as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: "project-1" }, { id: "project-2" }]);

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signIn("user@example.com", "password");
  });

  expect(mockPush).toHaveBeenCalledWith("/project-1");
  expect(createProject).not.toHaveBeenCalled();
});

test("signIn creates new project and redirects when no anon work and no projects", async () => {
  (signInAction as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true });
  (getProjects as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  (createProject as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "brand-new" });

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signIn("user@example.com", "password");
  });

  expect(createProject).toHaveBeenCalledWith(
    expect.objectContaining({ messages: [], data: {} })
  );
  expect(mockPush).toHaveBeenCalledWith("/brand-new");
});

test("signIn migrates anon work into a project on success", async () => {
  const anonData = {
    messages: [{ id: "1", role: "user", content: "Create a button" }],
    fileSystemData: { "/App.jsx": "content" },
  };
  (signInAction as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true });
  (getAnonWorkData as ReturnType<typeof vi.fn>).mockReturnValue(anonData);
  (createProject as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "migrated-project" });

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signIn("user@example.com", "password");
  });

  expect(createProject).toHaveBeenCalledWith(
    expect.objectContaining({
      messages: anonData.messages,
      data: anonData.fileSystemData,
    })
  );
  expect(clearAnonWork).toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledWith("/migrated-project");
  expect(getProjects).not.toHaveBeenCalled();
});

test("signIn does not redirect when credentials are invalid", async () => {
  (signInAction as ReturnType<typeof vi.fn>).mockResolvedValue({
    success: false,
    error: "Invalid credentials",
  });

  const { result } = renderHook(() => useAuth());

  let returnValue: any;
  await act(async () => {
    returnValue = await result.current.signIn("bad@example.com", "wrong");
  });

  expect(mockPush).not.toHaveBeenCalled();
  expect(returnValue).toEqual({ success: false, error: "Invalid credentials" });
});

test("signIn returns the result from the server action", async () => {
  const serverResult = { success: true };
  (signInAction as ReturnType<typeof vi.fn>).mockResolvedValue(serverResult);
  (getProjects as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: "p1" }]);

  const { result } = renderHook(() => useAuth());

  let returnValue: any;
  await act(async () => {
    returnValue = await result.current.signIn("user@example.com", "pass");
  });

  expect(returnValue).toEqual(serverResult);
});

// signUp — happy path mirrors signIn

test("signUp creates new project and redirects when no anon work and no projects", async () => {
  (signUpAction as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true });
  (createProject as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "signup-project" });

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signUp("new@example.com", "password123");
  });

  expect(mockPush).toHaveBeenCalledWith("/signup-project");
});

test("signUp migrates anon work on success", async () => {
  const anonData = {
    messages: [{ id: "1", role: "user", content: "hello" }],
    fileSystemData: { "/App.jsx": "export default function App() {}" },
  };
  (signUpAction as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true });
  (getAnonWorkData as ReturnType<typeof vi.fn>).mockReturnValue(anonData);
  (createProject as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "new-id" });

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signUp("new@example.com", "password123");
  });

  expect(createProject).toHaveBeenCalledWith(
    expect.objectContaining({ messages: anonData.messages })
  );
  expect(clearAnonWork).toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledWith("/new-id");
});

test("signUp does not redirect when registration fails", async () => {
  (signUpAction as ReturnType<typeof vi.fn>).mockResolvedValue({
    success: false,
    error: "Email already in use",
  });

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signUp("taken@example.com", "pass");
  });

  expect(mockPush).not.toHaveBeenCalled();
});

// isLoading state

test("isLoading is false initially", () => {
  const { result } = renderHook(() => useAuth());
  expect(result.current.isLoading).toBe(false);
});

test("isLoading is true while signIn is in progress", async () => {
  let resolveFn!: (v: any) => void;
  (signInAction as ReturnType<typeof vi.fn>).mockReturnValue(
    new Promise((resolve) => { resolveFn = resolve; })
  );

  const { result } = renderHook(() => useAuth());

  act(() => {
    result.current.signIn("user@example.com", "pass");
  });

  expect(result.current.isLoading).toBe(true);

  await act(async () => {
    resolveFn({ success: false });
  });

  expect(result.current.isLoading).toBe(false);
});

test("isLoading is true while signUp is in progress", async () => {
  let resolveFn!: (v: any) => void;
  (signUpAction as ReturnType<typeof vi.fn>).mockReturnValue(
    new Promise((resolve) => { resolveFn = resolve; })
  );

  const { result } = renderHook(() => useAuth());

  act(() => {
    result.current.signUp("user@example.com", "pass");
  });

  expect(result.current.isLoading).toBe(true);

  await act(async () => {
    resolveFn({ success: false });
  });

  expect(result.current.isLoading).toBe(false);
});

test("isLoading resets to false even when signIn throws", async () => {
  (signInAction as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Network error"));

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signIn("user@example.com", "pass").catch(() => {});
  });

  expect(result.current.isLoading).toBe(false);
});

// anon work edge case: messages array is empty but present

test("signIn does not migrate anon work when messages are empty", async () => {
  (signInAction as ReturnType<typeof vi.fn>).mockResolvedValue({ success: true });
  (getAnonWorkData as ReturnType<typeof vi.fn>).mockReturnValue({
    messages: [],
    fileSystemData: {},
  });
  (getProjects as ReturnType<typeof vi.fn>).mockResolvedValue([{ id: "existing" }]);

  const { result } = renderHook(() => useAuth());

  await act(async () => {
    await result.current.signIn("user@example.com", "pass");
  });

  // Empty messages array → falls through to getProjects
  expect(createProject).not.toHaveBeenCalled();
  expect(mockPush).toHaveBeenCalledWith("/existing");
});
