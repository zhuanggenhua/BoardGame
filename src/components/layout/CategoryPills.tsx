import { useTranslation } from 'react-i18next';
import { GAME_CATEGORIES } from '../../shared/gameCategories';

export type Category = 'All' | (typeof GAME_CATEGORIES)[number][0];

interface CategoryPillsProps {
    activeCategory: Category;
    onSelect: (category: Category) => void;
    variant?: 'classic' | 'platform';
}

export const CategoryPills = ({ activeCategory, onSelect, variant = 'classic' }: CategoryPillsProps) => {
    const { t } = useTranslation('common');
    const catalog: Array<{ id: Category; label: string }> = [{ id: 'All', label: t('category.all') }, ...GAME_CATEGORIES.map(([id, label]) => ({ id, label: t(`category.${id}`, { defaultValue: label }) }))];
    const shown = catalog;

    return (
        <div className="w-full">
            <div className={variant === 'platform' ? 'platform-category-list' : 'flex w-full flex-wrap items-center justify-center gap-2 px-1 py-1 font-serif sm:gap-3 sm:px-2 md:gap-6 md:px-6 md:py-2'}>
                {shown.map(({ id: category, label }) => {
                    const isActive = activeCategory === category;
                    return (
                        <button
                            key={category}
                            data-category={category}
                            aria-pressed={isActive}
                            onClick={() => onSelect(category)}
                            className={variant === 'platform' ? 'platform-ui-chip platform-category-button' : `
                                group relative inline-flex h-8 items-center text-sm tracking-wide transition-colors duration-300 cursor-pointer whitespace-nowrap px-2 sm:px-3
                                ${isActive ? 'text-parchment-base-text font-bold' : 'text-parchment-light-text hover:text-parchment-base-text'}
                            `}
                        >
                            {label}
                            {variant === 'classic' && <span className={`underline-center ${isActive ? '!left-0 !w-full' : ''}`} />}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
