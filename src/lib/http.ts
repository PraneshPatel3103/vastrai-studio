import { NextResponse } from "next/server";

export function json<T>(data: T, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

export function errorJson(message: string, status = 400, extra?: Record<string, unknown>) {
  return json({ error: message, ...extra }, status);
}

/** Extracts our named Postgres exceptions (e.g. NO_CREDITS) from a Supabase error. */
export function pgErrorCode(err: { message?: string } | null | undefined): string | null {
  const m = err?.message ?? "";
  const known = [
    "NO_CREDITS",
    "PLAN_EXPIRED",
    "GLOBAL_CAP_REACHED",
    "PAYMENT_NOT_FOUND",
    "PAYMENT_NOT_PENDING",
  ];
  return known.find((k) => m.includes(k)) ?? null;
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "0.0.0.0"
  );
}
