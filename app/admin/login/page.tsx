import type { Metadata } from "next";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Staff sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-turquoise px-4">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center">
          <Wordmark className="text-5xl" />
          <p className="mt-3 font-semibold text-white">Studio dashboard</p>
        </div>
        <div className="rounded-[var(--radius-card)] bg-white p-8 shadow-[8px_8px_0_var(--color-red)]">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
