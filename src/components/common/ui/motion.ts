import type { Transition, Variants } from 'framer-motion';

export const PLATFORM_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const PLATFORM_SPRING: Transition = {
    type: 'spring',
    stiffness: 460,
    damping: 34,
    mass: 0.78,
};

export const PLATFORM_POP_SPRING: Transition = {
    type: 'spring',
    stiffness: 580,
    damping: 22,
    mass: 0.6,
};

export function getHeroSlideTransition(direction: number, reduced: boolean | null) {
    if (reduced) {
        return {
            initial: { opacity: 1, x: 0 },
            animate: { opacity: 1, x: 0 },
            transition: { duration: 0.01 },
        };
    }
    const offset = direction === 0 ? 0 : direction > 0 ? 22 : -22;
    return {
        initial: { opacity: 0, x: offset },
        animate: { opacity: 1, x: 0 },
        transition: { duration: 0.24, ease: PLATFORM_EASE },
    };
}

export function getTabPanelMotion(reduced: boolean | null) {
    if (reduced) {
        return {
            initial: { opacity: 1, y: 0 },
            animate: { opacity: 1, y: 0 },
            transition: { duration: 0.01 },
        };
    }
    return {
        initial: { opacity: 0, y: 8 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.18, ease: PLATFORM_EASE },
    };
}

export function getFloatingBarVariants(reduced: boolean | null): Variants {
    if (reduced) {
        return {
            initial: { opacity: 0 },
            animate: { opacity: 1, transition: { duration: 0.12 } },
            exit: { opacity: 0, transition: { duration: 0.1 } },
        };
    }
    return {
        initial: { opacity: 0, y: 26, scale: 0.96 },
        animate: {
            opacity: 1,
            y: 0,
            scale: 1,
            transition: PLATFORM_SPRING,
        },
        exit: {
            opacity: 0,
            y: 18,
            scale: 0.97,
            transition: { duration: 0.15, ease: PLATFORM_EASE },
        },
    };
}
