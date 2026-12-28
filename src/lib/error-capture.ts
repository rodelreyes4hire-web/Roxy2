// Captures the original Error out-of-band so server.ts can recover the stack
// when h3 has already swallowed the throw into a generic 500 Response.

let lastCapturedError: { error: unknown; at: number } | undefined;
const TTL_MS = 5_000;

function record(error: unknown) {
  lastCapturedError = { error, at: Date.now() };
}

// h3's HTTPError serializes to {"status":500,"unhandled":true,"message":"HTTPError"} —
// no stack, no cause — so a plain console.error(error) reaches the log pipeline with
// the failure detail stripped. Expand Error-like args into a string that keeps the
// message, stack, and the full cause chain.
const CAUSE_DEPTH_LIMIT = 5;
const DESCRIPTION_LENGTH_LIMIT = 8_000;

export function describeError(error: unknown): string {
  const parts: string[] = [];
  const visited = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth < CAUSE_DEPTH_LIMIT && current != null; depth++) {
    if (visited.has(current)) break;
    visited.add(current);
    if (!(current instanceof Error)) {
      parts.push(typeof current === "string" ? current : safeStringify(current));
      break;
    }
    const label = depth === 0 ? "" : "caused by: ";
    const status = describeStatus(current);
    parts.push(`${label}${current.stack ?? `${current.name}: ${current.message}`}${status}`);
    current = current.cause;
  }
  return parts.join("\n").slice(0, DESCRIPTION_LENGTH_LIMIT);
}

function describeStatus(error: Error): string {
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
  const value = status ?? statusCode;
  return typeof value === "number" ? ` (status ${value})` : "";
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function isAbortMessage(text: string): boolean {
  const msg = text.trim().toLowerCase();
  if (!msg) return false;
  return (
    msg === "aborted" ||
    msg === "error: aborted" ||
    msg === "request aborted" ||
    msg === "stream aborted" ||
    msg === "socket hang up" ||
    msg.startsWith("error: aborted\n") ||
    msg.startsWith("aborterror:") ||
    msg.includes("caused by: error: aborted") ||
    msg.includes("caused by: aborterror") ||
    msg.includes("this operation was aborted") ||
    msg.includes("the operation was aborted") ||
    msg.includes("the user aborted a request") ||
    msg.includes("request was aborted") ||
    msg.includes("signal is aborted") ||
    msg.includes("the signal has been aborted")
  );
}

export function isAbortError(error: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth < CAUSE_DEPTH_LIMIT && current != null; depth++) {
    if (visited.has(current)) break;
    visited.add(current);

    if (typeof current === "string") {
      return isAbortMessage(current);
    }
    if (typeof current !== "object") break;

    const err = current as {
      name?: unknown;
      message?: unknown;
      code?: unknown;
      cause?: unknown;
    };
    const name = typeof err.name === "string" ? err.name : "";
    const msg = typeof err.message === "string" ? err.message : "";
    if (
      name === "AbortError" ||
      err.code === "ABORT_ERR" ||
      err.code === 20 ||
      err.code === "ERR_CANCELED" ||
      isAbortMessage(msg)
    ) {
      return true;
    }
    current = err.cause;
  }
  return false;
}

function isErrorLike(value: unknown): value is Error {
  return value instanceof Error;
}

// Wrap console.error so errors logged by any layer — including h3's internal
// unhandled-error logging, which this file cannot hook directly — are both
// recorded for consumeLastCapturedError and expanded before serialization.
const ORIGINAL_CONSOLE_ERROR_KEY = Symbol.for("app.errorCapture.originalConsoleError");
const globalStore = globalThis as Record<PropertyKey, unknown>;
const originalConsoleError =
  (globalStore[ORIGINAL_CONSOLE_ERROR_KEY] as typeof console.error | undefined) ??
  console.error.bind(console);
globalStore[ORIGINAL_CONSOLE_ERROR_KEY] = originalConsoleError;

console.error = (...args: unknown[]) => {
  const abortArg = args.find((arg) => isAbortError(arg));
  if (abortArg !== undefined) {
    // Still record the abort error so server.ts can classify a subsequent h3 500 as 499.
    record(abortArg);
    return;
  }
  const expanded = args.map((arg) => {
    if (!isErrorLike(arg)) return arg;
    record(arg);
    return describeError(arg);
  });
  originalConsoleError(...expanded);
};

const LISTENERS_INSTALLED_KEY = Symbol.for("app.errorCapture.listenersInstalled");
if (typeof globalThis.addEventListener === "function" && !globalStore[LISTENERS_INSTALLED_KEY]) {
  globalStore[LISTENERS_INSTALLED_KEY] = true;
  globalThis.addEventListener("error", (event) => {
    const err = (event as ErrorEvent).error ?? event;
    if (isAbortError(err)) return;
    record(err);
  });
  globalThis.addEventListener("unhandledrejection", (event) => {
    const reason = (event as PromiseRejectionEvent).reason;
    if (isAbortError(reason)) {
      event.preventDefault?.();
      return;
    }
    record(reason);
  });
}

export function consumeLastCapturedError(): unknown {
  if (!lastCapturedError) return undefined;
  if (Date.now() - lastCapturedError.at > TTL_MS) {
    lastCapturedError = undefined;
    return undefined;
  }
  const { error } = lastCapturedError;
  lastCapturedError = undefined;
  return error;
}
