"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { auth, ApiClientError } from "@/lib/api";
import { AuthLayout } from "@/components/auth/AuthLayout";

type State = "verifying" | "ok" | "error";

function VerifyEmail() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token");
  const [state, setState] = useState<State>("verifying");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setMessage("This verification link is missing its token.");
      return;
    }
    (async () => {
      try {
        await auth.verifyEmail(token);
        setState("ok");
      } catch (err) {
        setState("error");
        setMessage(
          err instanceof ApiClientError
            ? err.message
            : "We couldn't verify your email.",
        );
      }
    })();
  }, [token]);

  if (state === "verifying") {
    return (
      <div className="flex flex-col items-center py-6 text-center">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
        <p className="mt-4 text-sm text-ink-secondary">Verifying your email…</p>
      </div>
    );
  }

  if (state === "ok") {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
          <CheckCircle2 className="h-9 w-9 text-green-600" />
        </div>
        <h3 className="mt-4 text-lg font-bold text-ink-primary">
          Email verified 🎉
        </h3>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Your account is now fully verified. You&apos;re all set.
        </p>
        <button
          onClick={() => router.push("/home")}
          className="mt-6 w-full rounded-lg bg-primary py-3 font-semibold text-white transition-colors hover:bg-primary-600"
        >
          Go to ASAP
        </button>
      </div>
    );
  }

  return (
    <div className="text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
        <XCircle className="h-9 w-9 text-red-600" />
      </div>
      <h3 className="mt-4 text-lg font-bold text-ink-primary">
        Verification failed
      </h3>
      <p className="mt-1.5 text-sm text-ink-secondary">{message}</p>
      <Link
        href="/login"
        className="mt-6 inline-block w-full rounded-lg bg-primary py-3 font-semibold text-white transition-colors hover:bg-primary-600"
      >
        Back to sign in
      </Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthLayout title="Email verification" subtitle="Confirming your email address.">
      <Suspense fallback={null}>
        <VerifyEmail />
      </Suspense>
    </AuthLayout>
  );
}
