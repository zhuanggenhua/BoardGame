import { PlatformChip } from '../common/ui';
import { Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import type { GameManifestEntry, GameSetupStepperField } from '../../shared/gameManifest.types';
import {
    clampStepperSetupValue,
    isBooleanField,
    isMultiSelectField,
    isSelectField,
    isSetupFieldVisible,
    isStepperField,
    parseBooleanSetupValue,
    type GameSetupSelections,
} from '../../shared/gameSetupOptions';

interface SetupOptionsFieldsProps {
    gameManifest: Pick<GameManifestEntry, 'id' | 'setupOptions'>;
    selections: GameSetupSelections;
    onSelectionsChange: (next: GameSetupSelections) => void;
    t: TFunction;
    gameNamespace: string;
    numPlayers: number;
    literalLabels?: boolean;
}

export function SetupOptionsFields({
    gameManifest,
    selections,
    onSelectionsChange,
    t,
    gameNamespace,
    numPlayers,
    literalLabels = false,
}: SetupOptionsFieldsProps) {
    const setupFields = gameManifest.setupOptions;
    const setupEntries = useMemo(
        () => Object.entries(setupFields ?? {}),
        [setupFields],
    );
    const [stepperDrafts, setStepperDrafts] = useState<Record<string, string>>({});

    if (setupEntries.length === 0) {
        return null;
    }

    const resolveSetupLabel = (labelKey: string): string => {
        if (literalLabels) return labelKey;
        const gamePrefix = `games.${gameManifest.id}.`;
        if (labelKey.startsWith(gamePrefix)) {
            return t(labelKey.slice(gamePrefix.length), {
                ns: gameNamespace,
                defaultValue: labelKey,
            });
        }
        const gameScopedLabel = t(labelKey, {
            ns: gameNamespace,
            defaultValue: labelKey,
        });
        if (gameScopedLabel !== labelKey) {
            return gameScopedLabel;
        }
        return t(labelKey, { defaultValue: labelKey });
    };

    const updateSelectField = (fieldKey: string, value: string) => {
        onSelectionsChange({
            ...selections,
            [fieldKey]: value,
        });
    };

    const updateBooleanField = (fieldKey: string, checked: boolean) => {
        onSelectionsChange({
            ...selections,
            [fieldKey]: String(checked),
        });
    };

    const updateStepperField = (fieldKey: string, field: GameSetupStepperField, nextValue: number) => {
        const clamped = clampStepperSetupValue(field, nextValue);
        setStepperDrafts((current) => {
            if (!(fieldKey in current)) return current;
            const next = { ...current };
            delete next[fieldKey];
            return next;
        });
        onSelectionsChange({
            ...selections,
            [fieldKey]: String(clamped),
        });
    };

    const toggleMultiSelectFieldValue = (fieldKey: string, optionValue: string) => {
        const currentRaw = selections[fieldKey];
        const current = Array.isArray(currentRaw) ? currentRaw : [];
        const next = current.includes(optionValue)
            ? current.filter((value) => value !== optionValue)
            : [...current, optionValue];

        onSelectionsChange({
            ...selections,
            [fieldKey]: next,
        });
    };

    return (
        <div className="space-y-3">
            {setupEntries.map(([fieldKey, field]) => {
                if (!isSetupFieldVisible(field, selections, setupFields)) {
                    return null;
                }
                const fieldValue = selections[fieldKey];
                const isConditionalChild = Boolean(field.visibleWhen);
                const childWrapClass = isConditionalChild ? 'pl-3 ml-1 border-l-2 border-parchment-card-border/35' : '';

                if (isBooleanField(field)) {
                    const checked = parseBooleanSetupValue(fieldValue, field.default ?? false);
                    const label = resolveSetupLabel(field.labelKey);
                    return (
                        <div key={fieldKey} className={`flex items-center justify-between gap-3 py-1 ${childWrapClass}`}>
                            <span className="text-sm font-bold text-parchment-base-text">{label}</span>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={checked}
                                aria-label={label}
                                data-testid={`setup-option-boolean-${fieldKey}`}
                                onClick={() => updateBooleanField(fieldKey, !checked)}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                                    checked
                                        ? 'border-[#0b0c0e] bg-[#d5ff00]'
                                        : 'border-[#9ca3af] bg-[#e5e7eb]'
                                }`}
                            >
                                <span
                                    style={{ transform: checked ? 'translateX(22px)' : 'translateX(2px)' }}
                                    className={`inline-block h-4 w-4 rounded-full transition-transform ${
                                        checked
                                            ? 'bg-[#0b0c0e]'
                                            : 'bg-[#515860]'
                                    }`}
                                />
                            </button>
                        </div>
                    );
                }

                if (isStepperField(field)) {
                    const currentValue = clampStepperSetupValue(field, fieldValue);
                    const step = field.step ?? 1;
                    const label = resolveSetupLabel(field.labelKey);
                    const draftText = stepperDrafts[fieldKey];
                    const displayValue = draftText !== undefined ? draftText : String(currentValue);
                    const canDecrease = currentValue > field.min;
                    const canIncrease = currentValue < field.max;

                    return (
                        <div
                            key={fieldKey}
                            data-testid={`setup-option-stepper-${fieldKey}`}
                            className={`flex items-center justify-between gap-3 ${childWrapClass}`}
                        >
                            <label
                                htmlFor={`setup-option-stepper-input-${fieldKey}`}
                                className="text-sm font-bold text-parchment-base-text"
                            >
                                {label}
                            </label>
                            <div className="inline-flex items-center gap-1.5">
                                <PlatformChip
                                    type="button"
                                    disabled={!canDecrease}
                                    aria-label={`${label} -`}
                                    data-testid={`setup-option-stepper-${fieldKey}-decrease`}
                                    onClick={() => updateStepperField(fieldKey, field, currentValue - step)}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-parchment-card-border/40 bg-parchment-card-bg text-parchment-base-text disabled:opacity-40"
                                >
                                    <Minus size={14} aria-hidden="true" />
                                </PlatformChip>
                                <input
                                    id={`setup-option-stepper-input-${fieldKey}`}
                                    type="text"
                                    inputMode="numeric"
                                    aria-label={label}
                                    data-testid={`setup-option-stepper-${fieldKey}-input`}
                                    value={displayValue}
                                    onChange={(event) => {
                                        const raw = event.target.value.replace(/[^\d]/g, '');
                                        setStepperDrafts((current) => ({ ...current, [fieldKey]: raw }));
                                        if (raw !== '') {
                                            const parsed = Number(raw);
                                            if (Number.isFinite(parsed) && parsed >= field.min && parsed <= field.max) {
                                                onSelectionsChange({ ...selections, [fieldKey]: String(Math.floor(parsed)) });
                                            }
                                        }
                                    }}
                                    onBlur={() => {
                                        const raw = stepperDrafts[fieldKey];
                                        if (raw === undefined) return;
                                        updateStepperField(fieldKey, field, raw === '' ? currentValue : Number(raw));
                                    }}
                                    onKeyDown={(event) => {
                                        if (event.key === 'ArrowUp') {
                                            event.preventDefault();
                                            updateStepperField(fieldKey, field, currentValue + step);
                                        } else if (event.key === 'ArrowDown') {
                                            event.preventDefault();
                                            updateStepperField(fieldKey, field, currentValue - step);
                                        } else if (event.key === 'Enter') {
                                            const raw = stepperDrafts[fieldKey];
                                            if (raw !== undefined) {
                                                updateStepperField(fieldKey, field, raw === '' ? currentValue : Number(raw));
                                            }
                                        }
                                    }}
                                    className="h-8 w-14 rounded-[4px] border border-parchment-card-border/40 bg-parchment-card-bg px-2 text-center text-sm font-bold text-parchment-base-text focus:outline-none focus:border-parchment-base-text"
                                />
                                <PlatformChip
                                    type="button"
                                    disabled={!canIncrease}
                                    aria-label={`${label} +`}
                                    data-testid={`setup-option-stepper-${fieldKey}-increase`}
                                    onClick={() => updateStepperField(fieldKey, field, currentValue + step)}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-parchment-card-border/40 bg-parchment-card-bg text-parchment-base-text disabled:opacity-40"
                                >
                                    <Plus size={14} aria-hidden="true" />
                                </PlatformChip>
                            </div>
                        </div>
                    );
                }

                if (isSelectField(field)) {
                    const options = field.optionsByPlayerCount?.[numPlayers] ?? field.options ?? [];
                    const fallbackValue = (
                        field.default && options.some((option) => option.value === field.default)
                            ? field.default
                            : options[0]?.value
                    ) ?? '';
                    const selectedValue = (
                        typeof fieldValue === 'string' && options.some((option) => option.value === fieldValue)
                            ? fieldValue
                            : fallbackValue
                    );

                    if (field.presentation === 'segmented') {
                        return (
                            <div key={fieldKey}>
                                <label className="block text-sm font-bold text-parchment-base-text mb-2">
                                    {resolveSetupLabel(field.labelKey)}
                                </label>
                                <div className="flex flex-wrap gap-2">
                                    {options.map((option) => {
                                        const selected = option.value === selectedValue;
                                        const optionLabel = resolveSetupLabel(option.labelKey);
                                        return (
                                            <PlatformChip
                                                key={option.value}
                                                type="button"
                                                onClick={() => updateSelectField(fieldKey, option.value)}
                                                aria-pressed={selected}
                                                data-testid={`setup-option-select-${fieldKey}-${option.value}`}
                                                className={`inline-flex items-center rounded-[4px] border px-3 py-2 text-sm font-bold transition-colors cursor-pointer ${
                                                    selected
                                                        ? 'border-[#875b3b] bg-[#875b3b] text-[#f6e6cd] shadow-sm'
                                                        : 'border-parchment-card-border/30 bg-parchment-base-bg/40 text-parchment-light-text hover:border-parchment-base-text/40 hover:bg-parchment-card-bg hover:text-parchment-base-text'
                                                }`}
                                            >
                                                <span>{optionLabel}</span>
                                            </PlatformChip>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    }

                    return (
                        <div key={fieldKey}>
                            <label className="block text-sm font-bold text-parchment-base-text mb-2">
                                {resolveSetupLabel(field.labelKey)}
                            </label>
                            <select
                                aria-label={resolveSetupLabel(field.labelKey)}
                                data-testid={`setup-option-select-${fieldKey}`}
                                value={selectedValue}
                                onChange={(event) => updateSelectField(fieldKey, event.target.value)}
                                className="w-full px-4 py-2.5 rounded-[4px] text-base sm:text-sm border border-parchment-card-border/30 bg-parchment-card-bg text-parchment-base-text focus:outline-none focus:border-parchment-base-text cursor-pointer appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2212%22%20height%3D%2212%22%20viewBox%3D%220%200%2012%2012%22%3E%3Cpath%20fill%3D%22%23433422%22%20d%3D%22M2%204l4%204%204-4%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[right_12px_center]"
                            >
                                {options.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {resolveSetupLabel(option.labelKey)}
                                    </option>
                                ))}
                            </select>
                        </div>
                    );
                }

                if (!isMultiSelectField(field)) {
                    return null;
                }

                const selectedValues = Array.isArray(fieldValue)
                    ? fieldValue
                    : [...(field.default ?? field.options.map((option) => option.value))];

                return (
                    <div key={fieldKey}>
                        <label className="block text-sm font-bold text-parchment-base-text mb-2">
                            {resolveSetupLabel(field.labelKey)}
                        </label>
                        <div className="flex flex-wrap gap-2">
                            {field.options.map((option) => {
                                const enabled = selectedValues.includes(option.value);
                                const optionLabel = resolveSetupLabel(option.labelKey);

                                return (
                                    <PlatformChip
                                        key={option.value}
                                        type="button"
                                        onClick={() => toggleMultiSelectFieldValue(fieldKey, option.value)}
                                        aria-pressed={enabled}
                                        aria-label={enabled
                                            ? t('createRoom.disableOption', { label: optionLabel })
                                            : t('createRoom.enableOption', { label: optionLabel })}
                                        data-testid={`setup-option-toggle-${fieldKey}-${option.value}`}
                                        className={`inline-flex items-center rounded-[4px] border px-3 py-2 text-sm transition-colors cursor-pointer ${
                                            enabled
                                                ? 'border-emerald-700/70 bg-emerald-50 text-emerald-900 shadow-sm'
                                                : 'border-parchment-card-border/30 bg-parchment-base-bg/40 text-parchment-light-text hover:border-parchment-base-text/40 hover:bg-parchment-card-bg hover:text-parchment-base-text'
                                        }`}
                                    >
                                        <span>{optionLabel}</span>
                                    </PlatformChip>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
