// Cloudflare Turnstile, the bot check for guest sign-in. Cloudflare only
// allows its script to be loaded from their own URL, so it's added to the
// page here the first time it's needed, not bundled.

interface TurnstileOptions {
    sitekey: string;
    theme: 'light' | 'dark' | 'auto';
    appearance: 'interaction-only';
    retry: 'never';
    'refresh-expired': 'never';
    callback: (token: string) => void;
    'error-callback': (code: string) => boolean;
    'timeout-callback': () => void;
    'unsupported-callback': () => void;
}

interface Turnstile {
    render: (container: HTMLElement, options: TurnstileOptions) => string | undefined;
    remove: (widgetId: string) => void;
}

declare global {
    interface Window {
        turnstile?: Turnstile;
    }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
    scriptPromise ??= new Promise<Turnstile>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SCRIPT_URL;
        script.async = true;
        script.onload = () => {
            if (window.turnstile) {
                resolve(window.turnstile);
            } else {
                reject(new Error('Turnstile loaded without its API'));
            }
        };
        script.onerror = () => {
            script.remove();
            reject(new Error('Turnstile failed to load'));
        };
        document.head.appendChild(script);
    }).catch((error) => {
        // Forget the failed attempt so the next click can try again.
        scriptPromise = null;
        throw error;
    });
    return scriptPromise;
}

// Runs one check and returns its token. Each token works once and expires
// after five minutes, so this runs on click and not on page load. Most people
// see nothing. Cloudflare only shows a checkbox in the container if it wants one.
export async function getTurnstileToken(
    container: HTMLElement,
    sitekey: string,
    theme: 'light' | 'dark' | 'auto'
): Promise<string> {
    const turnstile = await loadTurnstile();
    let widgetId: string | undefined;

    try {
        return await new Promise<string>((resolve, reject) => {
            widgetId = turnstile.render(container, {
                sitekey,
                theme,
                appearance: 'interaction-only',
                retry: 'never',
                'refresh-expired': 'never',
                callback: resolve,
                'error-callback': (code) => {
                    reject(new Error(`Turnstile error ${code}`));
                    return true;
                },
                'timeout-callback': () => reject(new Error('Turnstile timed out')),
                'unsupported-callback': () => reject(new Error('Turnstile is not supported in this browser')),
            });
        });
    } finally {
        if (widgetId) {
            turnstile.remove(widgetId);
        }
    }
}
