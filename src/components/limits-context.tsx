'use client'

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { getLimitMessage, isLimited, type LimitCode, type Limited } from '@/lib/limits';
import { CreateAccountButton } from '@/components/create-account-button';
import { Button } from '@/components/ui/button';
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type Attempt<T> = { ok: true; value: T } | { ok: false };

interface LimitsContextValue {
    isGuest: boolean;
    showLimit: (code: LimitCode) => void;
    // Runs an action and tells the person when it didn't work, with the
    // limit popup or, for anything else, an alert starting with `failure`.
    attempt: <T>(action: () => Promise<T | Limited>, failure: string) => Promise<Attempt<T>>;
}

const LimitsContext = createContext<LimitsContextValue | null>(null);

export function LimitsProvider({ isGuest, children }: { isGuest: boolean; children: React.ReactNode }) {
    const [code, setCode] = useState<LimitCode | null>(null);
    const [open, setOpen] = useState(false);

    const showLimit = useCallback((newCode: LimitCode) => {
        setCode(newCode);
        setOpen(true);
    }, []);

    const attempt = useCallback(async <T,>(action: () => Promise<T | Limited>, failure: string): Promise<Attempt<T>> => {
        try {
            const result = await action();
            if (isLimited(result)) {
                showLimit(result.limit);
                return { ok: false };
            }
            return { ok: true, value: result };
        } catch (error) {
            // Deleting the board you're on redirects, which works by throwing
            // a special error. That one has to reach Next.js untouched.
            unstable_rethrow(error);
            console.error(`${failure}:`, error);
            alert(`${failure}. Please try again.`);
            return { ok: false };
        }
    }, [showLimit]);

    const value = useMemo(() => ({ isGuest, showLimit, attempt }), [isGuest, showLimit, attempt]);
    // Kept after closing, so the text doesn't vanish during the fade out.
    const message = code && getLimitMessage(code);

    return (
        <LimitsContext.Provider value={value}>
            {children}
            <AlertDialog open={open} onOpenChange={setOpen}>
                {message && (
                    <AlertDialogContent>
                        <AlertDialogTitle>{message.title}</AlertDialogTitle>
                        <AlertDialogDescription>{message.description}</AlertDialogDescription>
                        <AlertDialogFooter>
                            <AlertDialogCancel asChild>
                                <Button variant="outline">{message.dismiss}</Button>
                            </AlertDialogCancel>
                            {message.offerAccount && <CreateAccountButton />}
                        </AlertDialogFooter>
                    </AlertDialogContent>
                )}
            </AlertDialog>
        </LimitsContext.Provider>
    );
}

export function useLimits() {
    const context = useContext(LimitsContext);
    if (!context) {
        throw new Error('useLimits must be used inside LimitsProvider');
    }
    return context;
}
