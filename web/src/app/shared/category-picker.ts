import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { CATEGORIES, Category, categoryColor } from '../core/goals';
import { TranslatePipe, TranslationKey } from '../core/i18n';
import { prefersDark } from '../core/theme';

/** The four categories a muscle can be in, as buttons; the one it is in stands out. */
@Component({
  selector: 'app-category-picker',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (category of categories; track category) {
      <button
        type="button"
        [attr.data-category]="category"
        [attr.aria-pressed]="category === current()"
        [class.over]="category === over()"
        (click)="picked.emit(category)"
      >
        <span class="swatch" [style.background]="color(category)" aria-hidden="true"></span>
        {{ key(category) | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 8px;
    }
    button {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      text-align: left;
    }
    button[aria-pressed='true'] {
      border-color: var(--text-primary);
      font-weight: 600;
    }
    .over {
      background: var(--accent);
      color: var(--on-accent);
    }
    .swatch {
      flex: none;
      width: 12px;
      height: 12px;
      border-radius: 4px;
    }
  `,
})
export class CategoryPicker {
  readonly current = input<Category>();
  /** The one a muscle being dragged is over. */
  readonly over = input<Category | null>(null);
  readonly picked = output<Category>();

  protected readonly categories = CATEGORIES;
  private readonly dark = prefersDark();

  protected color(category: Category): string {
    return categoryColor(category, this.dark());
  }

  protected key(category: Category): TranslationKey {
    return `category.${category}`;
  }
}
