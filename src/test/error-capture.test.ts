import { describe, expect, it } from "vitest";

import { consumeLastCapturedError, describeError, isAbortError } from "@/lib/error-capture";

describe("error-capture abort detection", () => {
  it("recognizes Node client-disconnect Error('aborted') and nested causes", () => {
    const inner = new Error("aborted");
    const outer = new Error("aborted", { cause: inner });
    const resetAbort = Object.assign(new Error("aborted"), { code: "ECONNRESET" });

    expect(isAbortError(inner)).toBe(true);
    expect(isAbortError(outer)).toBe(true);
    expect(isAbortError(resetAbort)).toBe(true);
  });

  it("recognizes standard AbortError, ABORT_ERR, ERR_CANCELED, and DOM abort messages", () => {
    const domAbort = new Error("This operation was aborted");
    domAbort.name = "AbortError";

    const codeAbort = Object.assign(new Error("cancelled"), { code: "ABORT_ERR" });
    const axiosCancel = Object.assign(new Error("canceled"), { code: "ERR_CANCELED" });
    const wrappedCause = new Error("HTTPError", { cause: new Error("aborted") });

    expect(isAbortError(domAbort)).toBe(true);
    expect(isAbortError(codeAbort)).toBe(true);
    expect(isAbortError(axiosCancel)).toBe(true);
    expect(isAbortError(wrappedCause)).toBe(true);
  });

  it("recognizes stringified abort logs", () => {
    expect(isAbortError("Error: aborted")).toBe(true);
    expect(isAbortError("Error: aborted\ncaused by: Error: aborted")).toBe(true);
    expect(isAbortError("caused by: Error: aborted")).toBe(true);
  });

  it("does not suppress genuine application or database errors", () => {
    expect(isAbortError(new Error("Database connection failed"))).toBe(false);
    expect(isAbortError(new Error("Unauthorized"))).toBe(false);
    expect(isAbortError(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }))).toBe(
      false,
    );
    expect(isAbortError("TypeError: Cannot read properties of undefined")).toBe(false);
    expect(isAbortError(null)).toBe(false);
    expect(isAbortError(undefined)).toBe(false);
  });

  it("handles cyclic cause chains safely", () => {
    const cyclic: Error & { cause?: unknown } = new Error("some real error");
    cyclic.cause = cyclic;
    expect(isAbortError(cyclic)).toBe(false);
    expect(describeError(cyclic)).toContain("some real error");
  });

  it("records suppressed abort errors for server.ts 499 classification", () => {
    const abortErr = new Error("aborted", { cause: new Error("aborted") });
    console.error(abortErr);
    const captured = consumeLastCapturedError();
    expect(isAbortError(captured)).toBe(true);
  });
});
