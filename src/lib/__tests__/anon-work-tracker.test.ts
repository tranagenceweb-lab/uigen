import { test, expect, beforeEach, vi } from "vitest";
import {
  setHasAnonWork,
  getHasAnonWork,
  getAnonWorkData,
  clearAnonWork,
} from "@/lib/anon-work-tracker";

const STORAGE_KEY = "uigen_has_anon_work";
const DATA_KEY = "uigen_anon_data";

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

// setHasAnonWork

test("setHasAnonWork stores data when messages exist", () => {
  const messages = [{ id: "1", role: "user", content: "hello" }];
  const fileSystemData = { "/": { type: "directory" } };

  setHasAnonWork(messages, fileSystemData);

  expect(sessionStorage.getItem(STORAGE_KEY)).toBe("true");
  const stored = JSON.parse(sessionStorage.getItem(DATA_KEY)!);
  expect(stored.messages).toEqual(messages);
  expect(stored.fileSystemData).toEqual(fileSystemData);
});

test("setHasAnonWork stores data when file system has files beyond root", () => {
  const fileSystemData = {
    "/": { type: "directory" },
    "/App.jsx": { type: "file", content: "export default function App() {}" },
  };

  setHasAnonWork([], fileSystemData);

  expect(sessionStorage.getItem(STORAGE_KEY)).toBe("true");
});

test("setHasAnonWork does not store when no messages and only root in file system", () => {
  const fileSystemData = { "/": { type: "directory" } };

  setHasAnonWork([], fileSystemData);

  expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  expect(sessionStorage.getItem(DATA_KEY)).toBeNull();
});

test("setHasAnonWork does nothing on server (no window)", () => {
  const originalWindow = globalThis.window;
  // @ts-expect-error — simulate server environment
  delete globalThis.window;

  setHasAnonWork([{ id: "1", role: "user", content: "hello" }], {});

  // @ts-expect-error — restore
  globalThis.window = originalWindow;

  // sessionStorage was not written (SSR guard)
  expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
});

// getHasAnonWork

test("getHasAnonWork returns true when flag is set", () => {
  sessionStorage.setItem(STORAGE_KEY, "true");
  expect(getHasAnonWork()).toBe(true);
});

test("getHasAnonWork returns false when flag is not set", () => {
  expect(getHasAnonWork()).toBe(false);
});

test("getHasAnonWork returns false when flag has unexpected value", () => {
  sessionStorage.setItem(STORAGE_KEY, "yes");
  expect(getHasAnonWork()).toBe(false);
});

test("getHasAnonWork returns false on server (no window)", () => {
  const originalWindow = globalThis.window;
  // @ts-expect-error
  delete globalThis.window;

  const result = getHasAnonWork();

  // @ts-expect-error
  globalThis.window = originalWindow;
  expect(result).toBe(false);
});

// getAnonWorkData

test("getAnonWorkData returns parsed data when stored", () => {
  const payload = {
    messages: [{ id: "1", role: "user", content: "test" }],
    fileSystemData: { "/App.jsx": "content" },
  };
  sessionStorage.setItem(DATA_KEY, JSON.stringify(payload));

  const result = getAnonWorkData();

  expect(result).toEqual(payload);
});

test("getAnonWorkData returns null when no data stored", () => {
  expect(getAnonWorkData()).toBeNull();
});

test("getAnonWorkData returns null when stored data is invalid JSON", () => {
  sessionStorage.setItem(DATA_KEY, "{ not valid json");
  expect(getAnonWorkData()).toBeNull();
});

test("getAnonWorkData returns null on server (no window)", () => {
  const originalWindow = globalThis.window;
  // @ts-expect-error
  delete globalThis.window;

  const result = getAnonWorkData();

  // @ts-expect-error
  globalThis.window = originalWindow;
  expect(result).toBeNull();
});

// clearAnonWork

test("clearAnonWork removes both storage keys", () => {
  sessionStorage.setItem(STORAGE_KEY, "true");
  sessionStorage.setItem(DATA_KEY, JSON.stringify({ messages: [], fileSystemData: {} }));

  clearAnonWork();

  expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  expect(sessionStorage.getItem(DATA_KEY)).toBeNull();
});

test("clearAnonWork does not throw when keys are absent", () => {
  expect(() => clearAnonWork()).not.toThrow();
});

test("clearAnonWork does nothing on server (no window)", () => {
  const originalWindow = globalThis.window;
  // @ts-expect-error
  delete globalThis.window;

  expect(() => clearAnonWork()).not.toThrow();

  // @ts-expect-error
  globalThis.window = originalWindow;
});

// Round-trip

test("set then get returns original data", () => {
  const messages = [
    { id: "1", role: "user", content: "Create a button" },
    { id: "2", role: "assistant", content: "Here it is" },
  ];
  const fileSystemData = {
    "/": { type: "directory" },
    "/App.jsx": { type: "file", content: "export default function App() {}" },
  };

  setHasAnonWork(messages, fileSystemData);

  expect(getHasAnonWork()).toBe(true);
  const retrieved = getAnonWorkData();
  expect(retrieved?.messages).toEqual(messages);
  expect(retrieved?.fileSystemData).toEqual(fileSystemData);
});

test("set then clear then get returns null", () => {
  setHasAnonWork([{ id: "1", role: "user", content: "hello" }], {});
  clearAnonWork();

  expect(getHasAnonWork()).toBe(false);
  expect(getAnonWorkData()).toBeNull();
});
