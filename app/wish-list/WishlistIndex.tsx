"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "@/utils/supabase/useAccount";
import type { Wishlist } from "./types";
import { fetchWishlists, wishlistTitle } from "./wishlists";

// Every Wishlist, for Gifters and Guests. Owners go straight to their own and
// reach the others from there.
export default function WishlistIndex() {
  const account = useAccount();
  const router = useRouter();
  const [wishlists, setWishlists] = useState<Wishlist[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (account.kind === "owner") router.replace(`/wish-list/${account.handle}`);
  }, [account, router]);

  useEffect(() => {
    fetchWishlists().then(setWishlists, (e: Error) => setError(e.message));
  }, []);

  if (account.kind === "loading" || account.kind === "owner") return null;

  return (
    <>
      <h1 className="mb-6 text-5xl font-light">Wish lists</h1>
      {error && <p className="mb-4 rounded border border-danger/40 bg-danger/15 px-3 py-2 text-danger">{error}</p>}
      {wishlists === null ? (
        !error && <p className="text-muted">Loading…</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {wishlists.map((wishlist) => (
            <li key={wishlist.id}>
              <Link
                href={`/wish-list/${wishlist.handle}`}
                className="block rounded-[10px] border border-edge bg-surface p-6 text-2xl text-foreground transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-edge-hover christmas:rounded-2xl christmas:hover:translate-y-0 christmas:hover:bg-foreground/10"
              >
                {wishlistTitle(wishlist)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
