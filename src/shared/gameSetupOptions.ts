import type {
    GameManifestEntry,
    GameSetupBooleanField,
    GameSetupField,
    GameSetupMultiSelectField,
    GameSetupSelectOption,
    GameSetupSelectField,
    GameSetupStepperField,
} from './gameManifest.types';

export type GameSetupValue = string | string[];
export type GameSetupSelections = Record<string, GameSetupValue>;

export function isSelectField(field: GameSetupField): field is GameSetupSelectField {
    return field.type === 'select';
}

export function isMultiSelectField(field: GameSetupField): field is GameSetupMultiSelectField {
    return field.type === 'multi-select';
}

export function isBooleanField(field: GameSetupField): field is GameSetupBooleanField {
    return field.type === 'boolean';
}

export function isStepperField(field: GameSetupField): field is GameSetupStepperField {
    return field.type === 'stepper';
}

export function parseBooleanSetupValue(raw: unknown, fallback = false): boolean {
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return fallback;
}

export function clampStepperSetupValue(field: Pick<GameSetupStepperField, 'min' | 'max' | 'default'>, raw: unknown): number {
    const fallback = Math.min(field.max, Math.max(field.min, Math.floor(field.default ?? field.min)));
    const parsed = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : Number.NaN;
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(field.max, Math.max(field.min, Math.floor(parsed)));
}

export function isSetupFieldVisible(
    field: GameSetupField,
    selections: GameSetupSelections,
    allFields?: Record<string, GameSetupField>,
): boolean {
    const condition = field.visibleWhen;
    if (!condition) return true;
    const rawCurrent = selections[condition.field];
    const targetField = allFields?.[condition.field];
    if (targetField && isBooleanField(targetField)) {
        return parseBooleanSetupValue(rawCurrent, targetField.default ?? false) === Boolean(condition.equals);
    }
    if (targetField && isStepperField(targetField)) {
        return clampStepperSetupValue(targetField, rawCurrent) === Number(condition.equals);
    }
    return String(rawCurrent ?? '') === String(condition.equals);
}

function getSelectFieldOptions(field: GameSetupSelectField): GameSetupSelectOption[] {
    if (Array.isArray(field.options) && field.options.length > 0) {
        return field.options;
    }

    const optionsByPlayerCount = field.optionsByPlayerCount;
    if (!optionsByPlayerCount) {
        return [];
    }

    const sortedPlayerCounts = Object.keys(optionsByPlayerCount)
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value))
        .sort((left, right) => left - right);

    for (const playerCount of sortedPlayerCounts) {
        const options = optionsByPlayerCount[playerCount];
        if (Array.isArray(options) && options.length > 0) {
            return options;
        }
    }

    return [];
}

function getSelectAllowedValues(field: GameSetupSelectField): Set<string> {
    const values = new Set<string>();

    for (const option of getSelectFieldOptions(field)) {
        values.add(option.value);
    }

    const optionsByPlayerCount = field.optionsByPlayerCount;
    if (optionsByPlayerCount) {
        for (const options of Object.values(optionsByPlayerCount)) {
            if (!Array.isArray(options)) {
                continue;
            }
            for (const option of options) {
                values.add(option.value);
            }
        }
    }

    return values;
}

export function getDefaultSetupSelections(
    gameManifest: Pick<GameManifestEntry, 'setupOptions'> | undefined,
): GameSetupSelections {
    const selections: GameSetupSelections = {};
    const fields = gameManifest?.setupOptions ?? {};

    for (const [fieldKey, field] of Object.entries(fields)) {
        if (isMultiSelectField(field)) {
            selections[fieldKey] = [...(field.default ?? field.options.map((option) => option.value))];
            continue;
        }
        if (isBooleanField(field)) {
            selections[fieldKey] = String(field.default ?? false);
            continue;
        }
        if (isStepperField(field)) {
            selections[fieldKey] = String(clampStepperSetupValue(field, field.default));
            continue;
        }
        const options = getSelectFieldOptions(field);
        selections[fieldKey] = field.default ?? options[0]?.value ?? '';
    }

    return selections;
}

export function normalizeSetupSelections(
    gameManifest: Pick<GameManifestEntry, 'setupOptions'> | undefined,
    rawSelections?: Record<string, unknown> | null,
): GameSetupSelections {
    const defaults = getDefaultSetupSelections(gameManifest);
    const fields = gameManifest?.setupOptions ?? {};

    if (!rawSelections) {
        return defaults;
    }

    const normalized: GameSetupSelections = { ...defaults };

    for (const [fieldKey, field] of Object.entries(fields)) {
        const rawValue = rawSelections[fieldKey];

        if (isMultiSelectField(field)) {
            const allowedValues = new Set(field.options.map((option) => option.value));
            if (!Array.isArray(rawValue)) {
                continue;
            }
            normalized[fieldKey] = rawValue.filter(
                (value): value is string => typeof value === 'string' && allowedValues.has(value),
            );
            continue;
        }

        if (isBooleanField(field)) {
            if (rawValue === undefined) {
                continue;
            }
            normalized[fieldKey] = String(parseBooleanSetupValue(rawValue, field.default ?? false));
            continue;
        }

        if (isStepperField(field)) {
            if (rawValue === undefined) {
                continue;
            }
            normalized[fieldKey] = String(clampStepperSetupValue(field, rawValue));
            continue;
        }

        const allowedValues = getSelectAllowedValues(field);
        if (typeof rawValue === 'string' && allowedValues.has(rawValue)) {
            normalized[fieldKey] = rawValue;
        }
    }

    return normalized;
}
