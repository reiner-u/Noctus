'use client';

import {createClient} from '@/lib/supabase/client';
import { GuestSignIn } from '@/components/guest-sign-in';
import { PolicyLinks } from '@/components/policy-links';
import { linkGoogleToGuest, signInWithGoogle } from '@/lib/google-auth';

export default function LoginPage() {
    async function handleGoogleLogin() {
        // A guest who ends up here still has boards, so Google gets linked to
        // them. A normal login would leave those boards behind.
        const { data } = await createClient().auth.getUser();
        const error = data.user?.is_anonymous ? await linkGoogleToGuest() : await signInWithGoogle();

        if (error) {
            console.error('Error during login:', error.message);
        }
    }
    return (
        <div className="flex flex-col items-center justify-center min-h-screen px-4 py-2">
            <h1 className="text-4xl font-bold">Login</h1>
            <p className="mt-4 text-lg">This is the login page.</p>
            <button
                onClick={handleGoogleLogin}
                className="mt-6 px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
                Login with Google
            </button>
            <GuestSignIn />
            <div className="mt-8">
                <PolicyLinks />
            </div>
        </div>
    );
}
