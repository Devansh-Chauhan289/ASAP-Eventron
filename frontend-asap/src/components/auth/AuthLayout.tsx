"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useState } from "react";
import { CalendarCheck, Eye, EyeOff, Plane, ShieldCheck, Sparkles } from "lucide-react";

const FEATURES = [
  { Icon: CalendarCheck, title: "Discover & book events", sub: "Live inventory from Ticketmaster" },
  { Icon: Plane, title: "Plan the whole journey", sub: "Tickets, travel & stay in one place" },
  { Icon: ShieldCheck, title: "Secure payments", sub: "Powered by Stripe · refunds built in" },
];

/**
 * Premium split-screen shell for the auth pages: an animated branded panel on the left
 * (desktop) and the form on the right. Matches the rest of the product's visual language.
 */
export function AuthLayout({
  children,
  title,
  subtitle,
}: {
  children: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* ── Brand panel (desktop) ── */}
      <div className="relative hidden overflow-hidden bg-bg-dark lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 top-10 h-80 w-80 animate-float rounded-full bg-primary/40 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-96 w-96 animate-float-slow rounded-full bg-tag-recommended/30 blur-3xl" />
          <div className="absolute left-1/3 top-1/2 h-64 w-64 animate-float rounded-full bg-indigo-500/20 blur-3xl" />
        </div>

        <Link href="/" className="relative z-10 flex items-center gap-1">
          <span className="text-2xl font-extrabold text-primary">ASAP</span>
          <span className="text-2xl font-extrabold text-white">Eventron</span>
        </Link>

        <div className="relative z-10">
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-md text-4xl font-extrabold leading-tight text-white"
          >
            Plan events. Book travel.
            <span className="text-primary"> All in one place.</span>
          </motion.h1>
          <p className="mt-4 max-w-md text-white/70">
            From the moment you pick an event, ASAP orchestrates your tickets,
            transport and stay around it — one journey, one wallet.
          </p>

          <div className="mt-10 space-y-4">
            {FEATURES.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.1 + i * 0.08 }}
                className="flex items-center gap-3"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15 backdrop-blur">
                  <f.Icon className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="font-semibold text-white">{f.title}</p>
                  <p className="text-sm text-white/60">{f.sub}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-sm text-white/50">
          <Sparkles className="h-4 w-4 text-primary" />
          Trusted checkout · Bank-grade security · Instant confirmations
        </div>
      </div>

      {/* ── Form panel ── */}
      <div className="relative flex items-center justify-center bg-bg px-4 py-10">
        {/* mobile ambient glow */}
        <div className="pointer-events-none absolute inset-0 lg:hidden">
          <div className="absolute -left-16 top-0 h-56 w-56 animate-float rounded-full bg-primary/10 blur-3xl" />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative z-10 w-full max-w-sm"
        >
          <div className="mb-6 flex items-center justify-center gap-1 lg:hidden">
            <span className="text-2xl font-extrabold text-primary">ASAP</span>
            <span className="text-2xl font-extrabold text-ink-primary">Eventron</span>
          </div>
          <h2 className="text-center text-2xl font-extrabold text-ink-primary">
            {title}
          </h2>
          <p className="mt-1.5 text-center text-sm text-ink-secondary">{subtitle}</p>
          <div className="mt-7">{children}</div>
        </motion.div>
      </div>
    </div>
  );
}

/** Icon-prefixed input used across the auth forms. Password fields get a show/hide toggle. */
export function Field({
  icon,
  type,
  placeholder,
  value,
  onChange,
  autoComplete,
}: {
  icon: React.ReactNode;
  type: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
}) {
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";

  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-3.5 py-3 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
      <span className="text-ink-secondary">{icon}</span>
      <input
        type={isPassword && visible ? "text" : type}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="w-full bg-transparent text-sm outline-none placeholder:text-ink-secondary"
      />
      {isPassword && (
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="shrink-0 text-ink-secondary transition-colors hover:text-primary"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}
