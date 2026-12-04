import type { DetailedHTMLProps, HTMLAttributes } from 'react'

type MaterialElementProps<T extends HTMLElement = HTMLElement> = DetailedHTMLProps<
    HTMLAttributes<T>,
    T
> &
    Record<string, unknown>

declare module 'react' {
    namespace JSX {
        interface IntrinsicElements {
            'md-ripple': MaterialElementProps<HTMLElement & { disabled?: boolean }>
            'md-circular-progress': MaterialElementProps<
                HTMLElement & { indeterminate?: boolean; value?: number; max?: number }
            >
        }
    }
}
