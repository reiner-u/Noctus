'use client'

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { linkGoogleToGuest } from '@/lib/google-auth';

export function CreateAccountButton({ className }: { className?: string }) {
    const [pending, setPending] = useState(false);

    async function handleClick() {
        setPending(true);
        const error = await linkGoogleToGuest();
        if (error) {
            console.error('Error creating an account:', error.message);
            alert("Couldn't reach Google to create your account. Your boards are still here, please try again.");
        }
        // Also reset when it worked. The browser can bring this page back as
        // it was if someone presses Back on Google's page.
        setPending(false);
    }

    return (
        <Button onClick={handleClick} disabled={pending} className={className}>
            {pending ? 'Opening Google...' : 'Create an account'}
        </Button>
    );
}
