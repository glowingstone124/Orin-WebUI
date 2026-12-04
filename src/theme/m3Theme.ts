import {
    Blend,
    Contrast,
    Hct,
    MaterialDynamicColors,
    SchemeVibrant,
    TonalPalette,
    argbFromHex,
    hexFromArgb,
} from '@material/material-color-utilities'

export const M3_SEED_COLOR = '#0B57D0'

export interface ThemeSeedPreset {
    id: string
    label: string
    color: string
}

export const THEME_SEED_PRESETS: ThemeSeedPreset[] = [
    { id: 'cobalt-azure', label: '钴蓝', color: M3_SEED_COLOR },
    { id: 'quantum-blue', label: '量子蓝', color: '#2563EB' },
    { id: 'koishi-moss', label: '灰绿', color: '#5B8A72' },
    { id: 'terracotta', label: '赤陶', color: '#C85A32' },
    { id: 'amethyst', label: '紫晶', color: '#7C4DFF' },
]

const SUCCESS_SOURCE_ARGB = argbFromHex('#146C2E')
const WARNING_SOURCE_ARGB = argbFromHex('#8F4E00')
const dynamicColors = new MaterialDynamicColors()

const ROLE_ACCESSORS = {
    primary: () => dynamicColors.primary(),
    'on-primary': () => dynamicColors.onPrimary(),
    'primary-container': () => dynamicColors.primaryContainer(),
    'on-primary-container': () => dynamicColors.onPrimaryContainer(),
    secondary: () => dynamicColors.secondary(),
    'on-secondary': () => dynamicColors.onSecondary(),
    'secondary-container': () => dynamicColors.secondaryContainer(),
    'on-secondary-container': () => dynamicColors.onSecondaryContainer(),
    tertiary: () => dynamicColors.tertiary(),
    'on-tertiary': () => dynamicColors.onTertiary(),
    'tertiary-container': () => dynamicColors.tertiaryContainer(),
    'on-tertiary-container': () => dynamicColors.onTertiaryContainer(),
    surface: () => dynamicColors.surface(),
    'surface-dim': () => dynamicColors.surfaceDim(),
    'surface-bright': () => dynamicColors.surfaceBright(),
    'surface-container-lowest': () => dynamicColors.surfaceContainerLowest(),
    'surface-container-low': () => dynamicColors.surfaceContainerLow(),
    'surface-container': () => dynamicColors.surfaceContainer(),
    'surface-container-high': () => dynamicColors.surfaceContainerHigh(),
    'surface-container-highest': () => dynamicColors.surfaceContainerHighest(),
    'on-surface': () => dynamicColors.onSurface(),
    'on-surface-variant': () => dynamicColors.onSurfaceVariant(),
    outline: () => dynamicColors.outline(),
    'outline-variant': () => dynamicColors.outlineVariant(),
    'inverse-surface': () => dynamicColors.inverseSurface(),
    'inverse-on-surface': () => dynamicColors.inverseOnSurface(),
    'inverse-primary': () => dynamicColors.inversePrimary(),
    error: () => dynamicColors.error(),
    'on-error': () => dynamicColors.onError(),
    'error-container': () => dynamicColors.errorContainer(),
    'on-error-container': () => dynamicColors.onErrorContainer(),
} as const

export function normalizeHexColor(
    value: string | null | undefined,
    fallback = M3_SEED_COLOR
): string {
    const fallbackMatch = /^#?([0-9a-fA-F]{6})$/.exec(fallback.trim())
    const safeFallback = fallbackMatch ? `#${fallbackMatch[1].toLowerCase()}` : M3_SEED_COLOR
    if (typeof value !== 'string') return safeFallback

    const trimmed = value.trim()
    const sixDigitMatch = /^#?([0-9a-fA-F]{6})$/.exec(trimmed)
    if (sixDigitMatch) return `#${sixDigitMatch[1].toLowerCase()}`

    const threeDigitMatch = /^#?([0-9a-fA-F]{3})$/.exec(trimmed)
    if (!threeDigitMatch) return safeFallback

    const [red, green, blue] = threeDigitMatch[1].toLowerCase()
    return `#${red}${red}${green}${green}${blue}${blue}`
}

function buildSemanticTokens(
    sourceArgb: number,
    seedArgb: number,
    isDark: boolean,
    name: 'success' | 'warning'
): Record<string, string> {
    const harmonizedArgb = Blend.harmonize(sourceArgb, seedArgb)
    const palette = TonalPalette.fromInt(harmonizedArgb)

    if (isDark) {
        return {
            [`--md-sys-color-${name}`]: hexFromArgb(palette.tone(80)),
            [`--md-sys-color-on-${name}`]: hexFromArgb(palette.tone(20)),
            [`--md-sys-color-${name}-container`]: hexFromArgb(palette.tone(30)),
            [`--md-sys-color-on-${name}-container`]: hexFromArgb(palette.tone(90)),
        }
    }

    const foreground = hexFromArgb(palette.tone(100))
    let foregroundTone = 40
    let foregroundColor = hexFromArgb(palette.tone(foregroundTone))
    while (
        foregroundTone > 30 &&
        Contrast.ratioOfTones(
            Hct.fromInt(argbFromHex(foregroundColor)).tone,
            Hct.fromInt(argbFromHex(foreground)).tone
        ) < 4.52
    ) {
        foregroundTone -= 1
        foregroundColor = hexFromArgb(palette.tone(foregroundTone))
    }

    const harmonizedHct = Hct.fromInt(harmonizedArgb)
    const container = hexFromArgb(
        Hct.from(harmonizedHct.hue, Math.min(harmonizedHct.chroma, 22), 93).toInt()
    )
    let onContainerTone = 12
    let onContainer = hexFromArgb(palette.tone(onContainerTone))
    while (
        onContainerTone > 4 &&
        Contrast.ratioOfTones(
            Hct.fromInt(argbFromHex(onContainer)).tone,
            Hct.fromInt(argbFromHex(container)).tone
        ) < 4.52
    ) {
        onContainerTone -= 1
        onContainer = hexFromArgb(palette.tone(onContainerTone))
    }

    return {
        [`--md-sys-color-${name}`]: foregroundColor,
        [`--md-sys-color-on-${name}`]: foreground,
        [`--md-sys-color-${name}-container`]: container,
        [`--md-sys-color-on-${name}-container`]: onContainer,
    }
}

export function generateM3ColorTokens({
    seedHex = M3_SEED_COLOR,
    isDark = false,
    contrastLevel = 0,
}: {
    seedHex?: string
    isDark?: boolean
    contrastLevel?: number
} = {}): Record<string, string> {
    const normalizedSeed = normalizeHexColor(seedHex)
    const seedArgb = argbFromHex(normalizedSeed)
    const scheme = new SchemeVibrant(Hct.fromInt(seedArgb), isDark, contrastLevel)
    const tokens: Record<string, string> = {}

    for (const [role, getColor] of Object.entries(ROLE_ACCESSORS)) {
        tokens[`--md-sys-color-${role}`] = hexFromArgb(getColor().getArgb(scheme))
    }

    const primaryPalette = TonalPalette.fromInt(seedArgb)
    tokens['--primary-dark'] = hexFromArgb(primaryPalette.tone(isDark ? 88 : 30))
    tokens['--primary-light'] = hexFromArgb(primaryPalette.tone(isDark ? 92 : 70))

    Object.assign(
        tokens,
        buildSemanticTokens(SUCCESS_SOURCE_ARGB, seedArgb, isDark, 'success'),
        buildSemanticTokens(WARNING_SOURCE_ARGB, seedArgb, isDark, 'warning')
    )

    return tokens
}

export function applyM3ThemeToDocument({
    seedHex = M3_SEED_COLOR,
    isDark = false,
    contrastLevel = 0,
    root = typeof document === 'undefined' ? null : document.documentElement,
}: {
    seedHex?: string
    isDark?: boolean
    contrastLevel?: number
    root?: HTMLElement | null
} = {}): Record<string, string> {
    const tokens = generateM3ColorTokens({ seedHex, isDark, contrastLevel })
    if (!root) return tokens

    for (const [name, value] of Object.entries(tokens)) {
        root.style.setProperty(name, value)
    }
    return tokens
}
