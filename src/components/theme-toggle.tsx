'use client'

import { useState, useEffect } from 'react'
import { useTheme } from 'next-themes'
import { Sun, Moon } from 'lucide-react'

export function ThemeToggle() {
    const { theme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) {
        return null;
    }

    let icon;
    if (theme === 'dark') {
        icon = <Sun />;
    } else {
        icon = <Moon />;
    }
    return (
        <button
            aria-label={theme === 'dark' ? 'Use light mode' : 'Use dark mode'}
            title={theme === 'dark' ? 'Use light mode' : 'Use dark mode'}
            onClick={() => {
                if (theme === 'dark') {
                    setTheme('light');
                } else {
                    setTheme('dark');
                }
            }}
        >
            {icon}
        </button>
    );
}
