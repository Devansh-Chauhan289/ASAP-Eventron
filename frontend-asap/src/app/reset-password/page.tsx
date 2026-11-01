"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Lock, AlertCircle, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { auth, ApiClientError } from "@/lib/api";
import { clearTokens } from "@/lib/auth";
import { AuthLayout, Field } from "@/components/auth/AuthLayout";

function ResetPasswordForm() {
  const params = useSearchParams();
  const token = params.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      await auth.resetPassword(token!, password);
      // The backend revoked every session; drop any stale local tokens too.
      clearTokens();
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Couldn't reset your password. Try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
          <XCircle className="h-9 w-9 text-red-500" />
        </div>
        <h3 className="mt-4 text-lg font-bold text-ink-primary">Invalid reset link</h3>
        <p className="mt-1.5 text-sm text-ink-secondary">
          This link is missing its token. Request a new one below.
        </p>
        <Link
          href="/forgot-password"
          className="mt-6 block w-full rounded-lg bg-primary py-3 font-semibold text-white transition-colors hover:bg-primary-600"
        >
          Request a new link
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
          <CheckCircle2 className="h-9 w-9 text-green-600" />
        </div>
        <h3 className="mt-4 text-lg font-bold text-ink-primary">Password updated</h3>
        <p className="mt-1.5 text-sm text-ink-secondary">
          You&apos;ve been signed out everywhere. Sign in with your new password.
        </p>
        <Link
          href="/login"
          className="mt-6 block w-full rounded-lg bg-primary py-3 font-semibold text-white transition-colors hover:bg-primary-600"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {error}{" "}
            {/expired|used|invalid/i.test(error) && (
              <Link href="/forgot-password" className="font-semibold underline">
                Get a new link
              </Link>
            )}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <Field
          icon={<Lock className="h-4 w-4" />}
          type="password"
          placeholder="New password (min 8 characters)"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />
        <Field
          icon={<Lock className="h-4 w-4" />}
          type="password"
          placeholder="Confirm new password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
        />
        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-3 font-semibold text-white shadow-sm transition-all hover:bg-primary-600 hover:shadow-md disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? "Updating…" : "Reset password"}
        </button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthLayout title="Choose a new password" subtitle="Make it at least 8 characters.">
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </AuthLayout>
  );
}
