"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Mail, AlertCircle, Loader2, MailCheck, ArrowLeft } from "lucide-react";
import { auth, ApiClientError } from "@/lib/api";
import { AuthLayout, Field } from "@/components/auth/AuthLayout";

function ForgotPasswordForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await auth.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Something went wrong. Try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary-50">
          <MailCheck className="h-8 w-8 text-primary" />
        </div>
        <h3 className="mt-4 text-lg font-bold text-ink-primary">Check your inbox</h3>
        <p className="mt-1.5 text-sm text-ink-secondary">
          If an account exists for{" "}
          <span className="font-semibold text-ink-primary">{email.trim()}</span>, we&apos;ve
          sent a link to reset your password. It expires in 1 hour.
        </p>
        <Link
          href="/login"
          className="mt-6 block w-full rounded-lg bg-primary py-3 font-semibold text-white transition-colors hover:bg-primary-600"
        >
          Back to sign in
        </Link>
        <button
          onClick={() => setSent(false)}
          className="mt-3 text-sm font-semibold text-primary hover:underline"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <Field
          icon={<Mail className="h-4 w-4" />}
          type="email"
          placeholder="Email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
        />
        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-3 font-semibold text-white shadow-sm transition-all hover:bg-primary-600 hover:shadow-md disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? "Sending link…" : "Send reset link"}
        </button>
      </form>

      <Link
        href="/login"
        className="mt-5 flex items-center justify-center gap-1 text-sm font-semibold text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to sign in
      </Link>
    </>
  );
}

export default function ForgotPasswordPage() {
  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a reset link."
    >
      <Suspense fallback={null}>
        <ForgotPasswordForm />
      </Suspense>
    </AuthLayout>
  );
}
