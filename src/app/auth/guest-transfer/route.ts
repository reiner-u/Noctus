import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TRANSFER_COOKIE } from "@/lib/guest-transfer";

// These two are plain requests and not server actions, because the page goes
// to Google right after them. An action that changes a cookie also sends back
// a fresh copy of the page, and leaving while that's still loading crashes
// the page in Safari.

// Runs while still signed in as the guest, right before going to Google.
export async function POST() {
    const supabase = await createClient();
    const { data: token, error } = await supabase.rpc("start_guest_transfer");
    if (error) {
        console.error("Error starting the guest transfer:", error.message);
        return NextResponse.json({ ok: false }, { status: 400 });
    }

    (await cookies()).set(TRANSFER_COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        // Not strict, coming back from Google counts as another site.
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60,
    });
    return NextResponse.json({ ok: true });
}

export async function DELETE() {
    (await cookies()).delete(TRANSFER_COOKIE);
    return NextResponse.json({ ok: true });
}
