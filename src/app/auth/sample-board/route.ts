import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSampleBoard } from "@/lib/sample-board";

// Called right after starting a guest session, which happens in the browser.
// Google sign-ins get their sample board in /auth/callback. A plain request
// for the same reason as /auth/guest-transfer: the page is left right after.
export async function POST(request: Request) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    const boardId = data.user ? await createSampleBoard(supabase, data.user, request.headers) : null;
    return NextResponse.json({ boardId });
}
