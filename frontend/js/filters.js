/**
 * Category Filter Chips Module (T19)
 * Integrates with T15 (GET /api/categories) and T07 icon keys to render
 * interactive filter chips with live facility counts synced with pins & list.
 */
import { getCategoryPinMeta } from './pins.js';

export function computeFallbackCategories(configCategories = [], facilities = []) {
  const counts = new Map();
  facilities.forEach((item) => {
    const key = String(item?.icon_key ?? '').trim();
    if (key) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  });

  return configCategories.map((cat, index) => ({
    category_id: cat.category_id ?? index + 1,
    name: cat.name,
    icon_key: cat.icon_key,
    facility_count: counts.get(cat.icon_key) ?? 0,
  }));
}

export function getTotalCategoryCount(categories = []) {
  return categories.reduce((sum, item) => sum + (Number(item?.facility_count) || 0), 0);
}

export function getChipThemeClass(iconKey) {
  const key = String(iconKey ?? '').trim().toLowerCase();
  if (key === 'motorcycle_parking') return 'chip-motorcycle';
  if (key === 'water_dispenser') return 'chip-water';
  if (key === 'toilet') return 'chip-toilet';
  return '';
}

function createChipElement({
  categoryKey,
  categoryId = '',
  label,
  count,
  svgHtml = '',
  themeClass = '',
  isActive = false,
  onSelect,
}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = ['chip-btn', themeClass, isActive ? 'is-active' : ''].filter(Boolean).join(' ');
  button.dataset.category = categoryKey;
  if (categoryId) {
    button.dataset.categoryId = String(categoryId);
  }
  button.setAttribute('aria-pressed', String(isActive));

  if (svgHtml) {
    const iconSlot = document.createElement('span');
    iconSlot.className = 'chip-icon';
    iconSlot.setAttribute('aria-hidden', 'true');
    iconSlot.innerHTML = svgHtml;
    button.appendChild(iconSlot);
  }

  const labelEl = document.createElement('span');
  labelEl.className = 'chip-label';
  labelEl.textContent = label;
  button.appendChild(labelEl);

  if (Number.isFinite(count)) {
    const countEl = document.createElement('span');
    countEl.className = 'chip-count';
    countEl.textContent = String(count);
    button.appendChild(countEl);
  }

  button.addEventListener('click', () => {
    if (typeof onSelect !== 'function') return;
    const nextCategory = categoryKey !== 'all' && isActive ? 'all' : categoryKey;
    onSelect(nextCategory);
  });

  return button;
}

export function renderCategoryChips(
  containerEl,
  categories = [],
  { activeCategory = 'all', onSelect } = {},
) {
  if (!containerEl) return;

  containerEl.innerHTML = '';
  const fragment = document.createDocumentFragment();
  const totalCount = getTotalCategoryCount(categories);

  fragment.appendChild(
    createChipElement({
      categoryKey: 'all',
      label: 'All',
      count: totalCount,
      isActive: activeCategory === 'all',
      onSelect,
    }),
  );

  categories.forEach((cat) => {
    const iconKey = String(cat?.icon_key ?? '').trim();
    if (!iconKey) return;
    const meta = getCategoryPinMeta(iconKey);
    fragment.appendChild(
      createChipElement({
        categoryKey: iconKey,
        categoryId: cat.category_id,
        label: cat.name || meta.label,
        count: Number(cat.facility_count ?? 0),
        svgHtml: meta.svg,
        themeClass: getChipThemeClass(iconKey),
        isActive: activeCategory === iconKey,
        onSelect,
      }),
    );
  });

  containerEl.appendChild(fragment);

  if (!containerEl.dataset.keyboardBound) {
    containerEl.dataset.keyboardBound = 'true';
    containerEl.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const chips = Array.from(containerEl.querySelectorAll('.chip-btn'));
      const currentIndex = chips.indexOf(document.activeElement);
      if (currentIndex === -1 || chips.length === 0) return;
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const nextIndex = (currentIndex + delta + chips.length) % chips.length;
      chips[nextIndex]?.focus();
    });
  }
}
