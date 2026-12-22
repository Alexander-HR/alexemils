"use client";

import { useActionState } from "react";
import { inviteGifter } from "./actions";

const input =
  "rounded border border-edge bg-background px-3 py-2 text-foreground placeholder:text-overlay outline-none focus:border-edge-hover focus:ring-2 focus:ring-ring";

export default function InviteForm() {
  const [state, action, pending] = useActionState(inviteGifter, null);

  return (
    <form action={action} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      <label className="flex flex-1 flex-col gap-1">
        Name
        <input name="name" required placeholder="Mom" className={input} />
      </label>
      <label className="flex flex-1 flex-col gap-1">
        Email
        <input name="email" type="email" required className={input} />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-3 py-2 font-semibold text-accent-foreground transition-opacity duration-150 hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "Sending…" : "Send invite"}
      </button>
      {state && (
        <p className={`sm:basis-full ${state.ok ? "text-success" : "text-danger"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
