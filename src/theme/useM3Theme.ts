import { useCallback, useEffect, useState } from 'react'
import {
    M3_SEED_COLOR,
    THEME_SEED_PRESETS,
    applyM3ThemeToDocument,
    normalizeHexColor,
} from './m3Theme'

export type ThemeMode = 'light' | 'dark'

const THEME_STORAGE_KEY = 'theme'
const SEED_STORAGE_KEY = 'orin.m3-seed-color'

function prefersDarkTheme(): boolean {
    return typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
}

function readTheme(): ThemeMode {
    try {
        const savedTheme = localStorage.getItem(THEME_STORAGE_KEY)
        if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme
    } catch {
        // Continue with the system preference when local storage is unavailable.
    }
    return prefersDarkTheme() ? 'dark' : 'light'
}

function hasExplicitThemePreference(): boolean {
    try {
        return Boolean(localStorage.getItem(THEME_STORAGE_KEY))
    } catch {
        return false
    }
}

function readSeedColor(): string {
    try {
        return normalizeHexColor(localStorage.getItem(SEED_STORAGE_KEY))
    } catch {
        return M3_SEED_COLOR
    }
}

function getContrastLevel(): number {
    return typeof window !== 'undefined' &&
        window.matchMedia('(prefers-contrast: more)').matches
        ? 0.5
        : 0
}

function syncTheme(theme: ThemeMode, seedColor: string): void {
    if (typeof document === 'undefined') return

    const root = document.documentElement
    root.dataset.ui = 'modern'
    root.dataset.theme = theme

    const colorScheme = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
    let hasExplicitTheme = false
    try {
        hasExplicitTheme = Boolean(localStorage.getItem(THEME_STORAGE_KEY))
    } catch {
        // Keep the system color-scheme hint when storage is unavailable.
    }
    colorScheme?.setAttribute('content', hasExplicitTheme ? theme : 'light dark')

    applyM3ThemeToDocument({
        seedHex: seedColor,
        isDark: theme === 'dark',
        contrastLevel: getContrastLevel(),
        root,
    })
}

export function useM3Theme() {
    const [theme, setThemeState] = useState<ThemeMode>(readTheme)
    const [seedColor, setSeedColorState] = useState<string>(readSeedColor)

    useEffect(() => {
        syncTheme(theme, seedColor)
    }, [theme, seedColor])

    useEffect(() => {
        const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
        const contrastPreference = window.matchMedia('(prefers-contrast: more)')
        const handleSystemTheme = (event: MediaQueryListEvent) => {
            if (!hasExplicitThemePreference()) {
                setThemeState(event.matches ? 'dark' : 'light')
            }
        }
        const handleContrastPreference = () => syncTheme(theme, seedColor)
        const handleStorage = (event: StorageEvent) => {
            if (event.key === THEME_STORAGE_KEY) setThemeState(readTheme())
            if (event.key === SEED_STORAGE_KEY) setSeedColorState(readSeedColor())
        }

        colorScheme.addEventListener('change', handleSystemTheme)
        contrastPreference.addEventListener('change', handleContrastPreference)
        window.addEventListener('storage', handleStorage)
        return () => {
            colorScheme.removeEventListener('change', handleSystemTheme)
            contrastPreference.removeEventListener('change', handleContrastPreference)
            window.removeEventListener('storage', handleStorage)
        }
    }, [seedColor, theme])

    const setTheme = useCallback((nextTheme: ThemeMode) => {
        try {
            localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
        } catch {
            // The current page can still apply the selected theme without storage.
        }
        syncTheme(nextTheme, seedColor)
        setThemeState(nextTheme)
    }, [seedColor])

    const toggleTheme = useCallback(() => {
        setTheme(theme === 'dark' ? 'light' : 'dark')
    }, [setTheme, theme])

    const setSeedColor = useCallback((value: string) => {
        const normalized = normalizeHexColor(value)
        try {
            localStorage.setItem(SEED_STORAGE_KEY, normalized)
        } catch {
            // The current page can still apply the selected seed without storage.
        }
        syncTheme(theme, normalized)
        setSeedColorState(normalized)
    }, [theme])

    return {
        theme,
        seedColor,
        seedPresets: THEME_SEED_PRESETS,
        setTheme,
        setSeedColor,
        toggleTheme,
    }
}
