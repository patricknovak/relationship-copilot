"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isInviteCodeFormat } from "@/lib/invite";
import { createClient } from "@/lib/supabase/server";

// For a shared phone or tablet: the invite is open here, but the account
// signed in belongs to someone else. Signs out on this device only (their
// other devices stay signed in) and comes back to the invite after sign-in.
export async function switchAccountForInvite(code: string) {
  if (!isInviteCodeFormat(code)) redirect("/login");
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
  redirect(`/login?switch=1&next=/invite/${code}`);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Drop cached segments rendered with the signed-in header.
  revalidatePath("/", "layout");
  redirect("/");
}
