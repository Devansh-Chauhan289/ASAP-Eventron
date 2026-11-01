"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Mail, Lock, User, AlertCircle, Loader2, MailCheck } from "lucide-react";
import { auth, ApiClientError } from "@/lib/api";
import { AuthLayout, Field } from "@/components/auth/AuthLayout";
import { GoogleAuthButton, OrDivider } from "@/components/auth/GoogleAuthButton";

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/home";
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [resent, setResent] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      await auth.register({ email, password, displayName });
      setCreated(true); // tokens are set (logged in); show the verify-email notice
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not create your account. Try again.",
      );
      setLoading(false);
    }
  };

  // ── Success: email verification notice ──
  if (created) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary-50">
          <MailCheck className="h-8 w-8 text-primary" />
        </div>
        <h3 className="mt-4 text-lg font-bold text-ink-primary">
          Verify your email
        </h3>
        <p className="mt-1.5 text-sm text-ink-secondary">
          We sent a verification link to{" "}
          <span className="font-semibold text-ink-primary">{email}</span>. Click
          it to confirm your address — you can start exploring in the meantime.
        </p>

        <button
          onClick={() => router.push(next)}
          className="mt-6 w-full rounded-lg bg-primary py-3 font-semibold text-white transition-colors hover:bg-primary-600"
        >
          Continue to ASAP
        </button>
        <button
          onClick={async () => {
            try {
              await auth.resendVerification();
              setResent(true);
            } catch {
              /* ignore */
            }
          }}
          disabled={resent}
          className="mt-3 text-sm font-semibold text-primary hover:underline disabled:text-ink-secondary disabled:no-underline"
        >
          {resent ? "Verification email re-sent ✓" : "Resend verification email"}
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

      <GoogleAuthButton
        onSuccess={() => router.push(next)}
        onError={(m) => setError(m)}
      />
      <OrDivider label="or sign up with email" />

      <form onSubmit={handleRegister} className="space-y-3">
        <Field
          icon={<User className="h-4 w-4" />}
          type="text"
          placeholder="Full name"
          value={displayName}
          onChange={setDisplayName}
        />
        <Field
          icon={<Mail className="h-4 w-4" />}
          type="email"
          placeholder="Email"
          value={email}
          onChange={setEmail}
        />
        <Field
          icon={<Lock className="h-4 w-4" />}
          type="password"
          placeholder="Password (min 8 characters)"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
        />

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-3 font-semibold text-white shadow-sm transition-all hover:bg-primary-600 hover:shadow-md disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? "Creating account…" : "Create Account"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-ink-secondary">
        Already have an account?{" "}
        <Link
          href={`/login?next=${encodeURIComponent(next)}`}
          className="font-semibold text-primary hover:underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}

export default function RegisterPage() {
  return (
    <AuthLayout
      title="Create your account"
      subtitle="Plan events, book travel, manage the whole trip in one place."
    >
      <Suspense fallback={null}>
        <RegisterForm />
      </Suspense>
    </AuthLayout>
  );
}
