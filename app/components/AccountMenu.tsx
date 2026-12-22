"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { useAccount } from "@/utils/supabase/useAccount";

export default function AccountMenu() {
  const account = useAccount();
  const router = useRouter();

  if (account.kind === "loading") return null;

  if (account.kind === "logged-out") {
    return (
      <Link
        href="/login"
        className="text-lg text-subtext transition-colors duration-150 hover:text-accent christmas:text-foreground christmas:hover:opacity-80"
      >
        Login
      </Link>
    );
  }

  async function logOut() {
    await createClient().auth.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-3">
      {account.kind === "owner" && (
        <Link
          href="/owner"
          className="text-sm text-link underline underline-offset-3 transition-colors duration-150 hover:text-link-hover christmas:text-foreground christmas:hover:opacity-80"
        >
          Manage
        </Link>
      )}
      <span className="text-lg text-foreground">
        {account.displayName || "Logged in"}
        {account.kind === "owner" && (
          <span className="ml-2 rounded-full bg-tag px-2 py-0.5 text-xs font-semibold text-tag-foreground christmas:rounded christmas:bg-foreground/15 christmas:px-1.5 christmas:font-normal christmas:text-foreground">
            Owner
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={logOut}
        className="rounded border border-edge px-2 py-0.5 text-sm text-foreground transition-colors duration-150 hover:border-edge-hover hover:bg-surface-hover christmas:border-foreground/70 christmas:hover:bg-foreground/10"
      >
        Log out
      </button>
    </div>
  );
}
