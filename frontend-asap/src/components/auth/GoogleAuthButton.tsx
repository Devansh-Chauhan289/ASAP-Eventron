"use client";

import { GoogleOAuthProvider, GoogleLogin } from "@react-oauth/google";
import { auth, ApiClientError } from "@/lib/api";

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

/**
 * "Continue with Google" button. Self-contained (includes the provider). Renders nothing
 * if NEXT_PUBLIC_GOOGLE_CLIENT_ID isn't configured, so the page degrades gracefully.
 */
export function GoogleAuthButton({
  onSuccess,
  onError,
}: {
  onSuccess: () => void;
  onError: (message: string) => void;
}) {
  if (!CLIENT_ID) return null;

  return (
    <GoogleOAuthProvider clientId={CLIENT_ID}>
      <div className="flex w-full justify-center [color-scheme:light]">
        <GoogleLogin
          onSuccess={async (cred) => {
            if (!cred.credential) {
              onError("No Google credential returned");
              return;
            }
            try {
              await auth.google(cred.credential);
              onSuccess();
            } catch (e) {
              onError(
                e instanceof ApiClientError
                  ? e.message
                  : "Google sign-in failed",
              );
            }
          }}
          onError={() => onError("Google sign-in was cancelled")}
          theme="outline"
          size="large"
          width="320"
          text="continue_with"
          shape="rectangular"
        />
      </div>
    </GoogleOAuthProvider>
  );
}

/** "or" divider used between Google and the email form. */
export function OrDivider({ label = "or continue with email" }: { label?: string }) {
  return (
    <div className="my-5 flex items-center gap-3">
      <div className="h-px flex-1 bg-gray-200" />
      <span className="text-xs font-medium uppercase tracking-wide text-ink-secondary">
        {label}
      </span>
      <div className="h-px flex-1 bg-gray-200" />
    </div>
  );
}
