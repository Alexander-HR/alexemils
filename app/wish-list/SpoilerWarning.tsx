"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

export default function SpoilerWarning({
  ownerName,
  onContinue,
}: {
  ownerName: string;
  onContinue: () => void;
}) {
  const router = useRouter();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="spoiler-warning-title"
      className="mx-auto mt-10 max-w-md rounded-[10px] border border-edge bg-surface p-6 text-center christmas:rounded-2xl"
    >
      <h2 id="spoiler-warning-title" className="mb-2 text-2xl">
        You&apos;re not logged in
      </h2>
      <p className="mb-6 text-subtext">
        This page shows which gifts have already been claimed. If you&apos;re
        {` ${ownerName}`}, go back so you don&apos;t spoil the surprise!
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => router.push("/")}
          className="rounded-lg border border-edge px-3 py-1.5 text-foreground transition-colors duration-150 hover:border-edge-hover hover:bg-surface-hover christmas:border-foreground/70 christmas:hover:bg-foreground/10"
        >
          Go back
        </button>
        <Link
          href="/login"
          className="rounded-lg border border-edge px-3 py-1.5 text-foreground transition-colors duration-150 hover:border-edge-hover hover:bg-surface-hover christmas:border-foreground/70 christmas:hover:bg-foreground/10"
        >
          Log in
        </Link>
        <button
          type="button"
          onClick={onContinue}
          className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-foreground transition-opacity duration-150 hover:opacity-90"
        >
          Continue
        </button>
      </div>
    </div>
  );
}
