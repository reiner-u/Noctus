import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TRANSFER_COOKIE, claimGuestTransfer } from "@/lib/guest-transfer";
import { createSampleBoard } from "@/lib/sample-board";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code");
    const errorCode = searchParams.get("error_code");
    const goTo = (path: string) => NextResponse.redirect(new URL(path, request.url));

    const supabase = await createClient();
    // Who was signed in before coming back from Google, if anyone.
    const { data: before } = await supabase.auth.getClaims();
    const guestId = before?.claims.is_anonymous ? before.claims.sub : null;

    if (!code) {
        // That Google account already has a Noctus account, so it can't be
        // linked to the guest. Ask what to do with the guest's boards.
        if (guestId && (errorCode === "identity_already_exists" || errorCode === "email_exists")) {
            return goTo("/guest-boards");
        }
        return goTo(guestId ? "/?account=failed" : "/login");
    }

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
        console.error("Error finishing the Google login:", error.message);
        if (guestId) {
            return goTo("/?account=failed");
        }
        return NextResponse.json({ error: "Failed login, try again :)" }, { status: 400 });
    }

    if (guestId && data.user?.id === guestId) {
        // Left over if they first chose to move the boards and then came back.
        (await cookies()).delete(TRANSFER_COOKIE);
        return goTo("/?account=created");
    }

    const token = (await cookies()).get(TRANSFER_COOKIE)?.value;
    if (token) {
        const moved = await claimGuestTransfer(supabase, token);
        return goTo(moved === null ? "/guest-boards" : `/?moved=${moved}`);
    }

    const sampleBoardId = data.user && (await createSampleBoard(supabase, data.user, request.headers));
    return goTo(sampleBoardId ? `/board/${sampleBoardId}` : "/");
}
