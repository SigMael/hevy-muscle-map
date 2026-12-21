import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { AdvancedMode } from '../../core/advanced';
import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { layoutOf } from '../../core/figure-layout';
import { MuscleInfo, MuscleLine, MuscleSetup, Region } from '../../core/models';
import { REGIONS, shortName } from '../../core/muscles';
import {
  MyMusclesStore,
  listMuscles,
  newMuscleId,
  optionalMuscles,
  partsOf,
} from '../../core/my-muscles';
import { prefersDark } from '../../core/theme';
import { AdvancedInvite } from '../../shared/advanced-invite';
import { ConnectPanel } from '../connect/connect';
import { Body3d } from '../dashboard/body-3d';
import { MERGE_PRESETS } from './presets';

/** A muscle to add, or one to detail into its parts, picked from the anatomy. */
type Choice =
  { kind: 'add'; muscle: MuscleInfo } | { kind: 'split'; muscle: MuscleInfo; parts: MuscleInfo[] };

/** What the page is in the middle of. */
type Flow =
  | { kind: 'idle' }
  | { kind: 'catalog'; choice: Choice | null }
  | { kind: 'merge'; muscle: MuscleInfo; others: string[]; name: string }
  | { kind: 'rename'; muscle: MuscleInfo; name: string };

const OWN = { light: '#257de0', lightAlt: '#0f4a96', dark: '#338ced', darkAlt: '#84b9f3' };
const BASE = { light: '#b9cfeb', dark: '#38506e' };

/**
 * Where the user shapes their own muscle list from the body's anatomy: add a muscle the
 * standard list leaves out, detail one into its anatomical parts, merge, rename or hide.
 * Every choice shows on the figure before it is made; every change is saved at once, can be
 * undone, and every page then counts in the new list.
 */
@Component({
  selector: 'app-customize-page',
  imports: [TranslatePipe, RouterLink, ConnectPanel, Body3d, AdvancedInvite],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customize-page.html',
  styleUrl: './customize-page.css',
})
export class CustomizePage {
  /** Set by the `/demo/...` route: changes stay on screen, nothing is saved. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  protected readonly store = inject(MyMusclesStore);
  protected readonly advanced = inject(AdvancedMode);
  private readonly router = inject(Router);
  private readonly dark = prefersDark();
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly figure = viewChild<ElementRef<HTMLElement>>('figure');

  protected readonly flow = signal<Flow>({ kind: 'idle' });
  protected readonly selected = signal<string | null>(null);
  /** What the last change was, to say so and offer to undo it. */
  protected readonly toast = signal<{
    key: TranslationKey;
    name: string;
    before: MuscleSetup;
  } | null>(null);
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  protected readonly flat = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;

  protected readonly notConnected = computed(() => {
    const error = this.store.resource.error();
    return error instanceof HttpErrorResponse && error.status === 401;
  });

  /** The choice being looked at in the catalog. */
  protected readonly choice = computed(() => {
    const flow = this.flow();
    return flow.kind === 'catalog' ? flow.choice : null;
  });

  /** The setup with the change being looked at, to preview it on the figure. */
  protected readonly preview = computed<MuscleSetup>(() => {
    const setup = this.store.setup();
    const flow = this.flow();
    const choice = this.choice();
    if (choice?.kind === 'add') return withAdded(setup, choice.muscle.id);
    if (choice?.kind === 'split') return { ...setup, splits: [...setup.splits, choice.muscle.id] };
    if (flow.kind === 'merge' && flow.others.length > 0) {
      const merge = {
        id: 'preview-merge',
        name: flow.name,
        muscles: [flow.muscle.id, ...flow.others],
      };
      return { ...setup, merges: [...setup.merges, merge] };
    }
    return setup;
  });
  protected readonly layout = computed(() => layoutOf(this.preview(), this.store.catalog()));
  /** The list as it will be: the user's muscles in the order pages show them. */
  protected readonly muscles = computed(() =>
    listMuscles(this.store.base(), this.store.catalog(), this.preview()),
  );
  protected readonly lines = computed<MuscleLine[]>(() =>
    this.muscles().map((m) => ({ ...m, sets_per_week: 0, estimated_share: 0 })),
  );
  /**
   * The user's own muscles in the accent colour, two shades in turn so neighbouring parts
   * stand apart; the standard ones in a quiet one.
   */
  protected readonly fills = computed(() => {
    const own = this.dark() ? OWN.dark : OWN.light;
    const ownAlt = this.dark() ? OWN.darkAlt : OWN.lightAlt;
    const base = this.dark() ? BASE.dark : BASE.light;
    let count = 0;
    return new Map(
      this.muscles().map((m) => {
        if (!m.origin || m.origin === 'referential') return [m.id, base];
        return [m.id, count++ % 2 === 0 ? own : ownAlt];
      }),
    );
  });
  protected readonly describe = computed(() => (muscle: MuscleLine) => ({
    name: shortName(muscle, this.i18n.lang()),
    value: 0,
  }));
  /** The muscles a catalog choice brings, kept in colour on the figure while others fade. */
  protected readonly shown = computed<ReadonlySet<string> | null>(() => {
    const choice = this.choice();
    if (!choice) return null;
    return new Set(choice.kind === 'add' ? [choice.muscle.id] : choice.parts.map((p) => p.id));
  });
  /** What glows on the figure, the camera turning to it. */
  protected readonly highlighted = computed(() => {
    const flow = this.flow();
    const choice = this.choice();
    if (choice) return choice.kind === 'add' ? choice.muscle.id : (choice.parts[0]?.id ?? null);
    if (flow.kind === 'merge') return flow.others.length ? 'preview-merge' : flow.muscle.id;
    return flow.kind === 'idle' ? this.selected() : null;
  });

  /** Muscles to add, from the referential's anatomy. */
  protected readonly addOptions = computed(() => {
    const added = new Set(this.store.setup().added);
    return optionalMuscles(this.store.catalog()).map((muscle) => ({
      muscle,
      inList: added.has(muscle.id),
    }));
  });
  /** Muscles of the standard list that can be detailed into their anatomical parts. */
  protected readonly splitOptions = computed(() => {
    const setup = this.store.setup();
    const merged = new Set(setup.merges.flatMap((m) => m.muscles));
    return this.store
      .base()
      .map((muscle) => ({
        muscle,
        parts: partsOf(this.store.catalog(), muscle.id),
        inList: setup.splits.includes(muscle.id),
        merged: merged.has(muscle.id),
      }))
      .filter((option) => option.parts.length > 0);
  });

  protected readonly regions = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: this.muscles().filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );
  protected readonly hiddenMuscles = computed(() => {
    const setup = this.store.setup();
    return listMuscles(this.store.base(), this.store.catalog(), { ...setup, hidden: [] }).filter(
      (m) => setup.hidden.includes(m.id),
    );
  });
  protected readonly selectedMuscle = computed(() =>
    this.muscles().find((m) => m.id === this.selected()),
  );
  protected readonly changes = computed(() => {
    const s = this.store.setup();
    return {
      added: s.added.length,
      split: s.splits.length,
      merged: s.merges.length,
      hidden: s.hidden.length,
      renamed: Object.keys(s.names).length,
    };
  });
  protected readonly hasChanges = computed(() => Object.values(this.changes()).some((n) => n > 0));

  constructor() {
    effect(() => this.store.use(this.demo()));
  }

  /** Hides the advanced tools again; the list keeps counting as it is. */
  protected turnOffAdvanced(): void {
    this.advanced.set(false);
    this.router.navigate(['/']);
  }

  // Names

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected fullName(muscle: MuscleInfo): string {
    return this.i18n.lang() === 'fr' ? muscle.name_fr : muscle.name;
  }

  protected why(muscle: MuscleInfo): string | undefined {
    return this.i18n.lang() === 'fr' ? muscle.why_fr : muscle.why;
  }

  protected nameOf(id: string): string {
    const muscle = listMuscles(this.store.base(), this.store.catalog(), {
      ...this.preview(),
      hidden: [],
    }).find((m) => m.id === id);
    return muscle ? this.name(muscle) : id;
  }

  protected regionKey(region: Region): TranslationKey {
    return `region.${region}`;
  }

  protected originKey(muscle: MuscleInfo): TranslationKey | null {
    if (muscle.renamed) return 'origin.renamed';
    switch (muscle.origin) {
      case 'added':
        return 'origin.added';
      case 'part':
        return 'origin.part';
      case 'merged':
        return 'origin.merged';
      default:
        return null;
    }
  }

  protected canSplit(muscle: MuscleInfo): boolean {
    return (
      (muscle.origin ?? 'referential') === 'referential' &&
      partsOf(this.store.catalog(), muscle.id).length > 0
    );
  }

  // Selecting

  protected select(id: string | null): void {
    if (this.flow().kind !== 'idle') return;
    this.selected.set(id);
    if (id) this.scrollTo(this.panel(), 'nearest');
  }

  protected cancel(): void {
    this.flow.set({ kind: 'idle' });
  }

  // The catalog

  protected openCatalog(): void {
    this.selected.set(null);
    this.flow.set({ kind: 'catalog', choice: null });
  }

  protected chooseAdd(muscle: MuscleInfo): void {
    this.flow.set({ kind: 'catalog', choice: { kind: 'add', muscle } });
    this.scrollTo(this.figure(), 'start');
  }

  protected chooseSplit(muscle: MuscleInfo): void {
    const parts = partsOf(this.store.catalog(), muscle.id);
    this.flow.set({ kind: 'catalog', choice: { kind: 'split', muscle, parts } });
    this.scrollTo(this.figure(), 'start');
  }

  /** Back to the catalog's list, nothing chosen. */
  protected unchoose(): void {
    this.flow.set({ kind: 'catalog', choice: null });
  }

  protected confirmChoice(): void {
    const choice = this.choice();
    if (!choice) return;
    const setup = this.store.setup();
    if (choice.kind === 'add') {
      this.commit(
        withAdded(setup, choice.muscle.id),
        'done.added',
        this.name(choice.muscle),
        choice.muscle.id,
      );
    } else {
      this.commit(
        { ...setup, splits: [...setup.splits, choice.muscle.id] },
        'done.split',
        this.name(choice.muscle),
        choice.parts[0]?.id,
      );
    }
  }

  // Changing a muscle of the list

  protected startSplit(muscle: MuscleInfo): void {
    this.selected.set(null);
    this.chooseSplit(muscle);
  }

  protected startMerge(muscle: MuscleInfo): void {
    const preset = MERGE_PRESETS.find((p) => p.muscles.includes(muscle.id));
    const free = new Set(this.mergeCandidates(muscle).map((m) => m.id));
    const others = (preset?.muscles ?? []).filter((id) => id !== muscle.id && free.has(id));
    this.flow.set({
      kind: 'merge',
      muscle,
      others,
      name: preset && others.length ? preset.name[this.i18n.lang()] : this.name(muscle),
    });
  }

  /** The standard muscles of the same region that are still whole and unmerged. */
  protected mergeCandidates(muscle: MuscleInfo): MuscleInfo[] {
    return listMuscles(this.store.base(), this.store.catalog(), this.store.setup()).filter(
      (m) =>
        m.id !== muscle.id &&
        m.region === muscle.region &&
        (m.origin ?? 'referential') === 'referential',
    );
  }

  protected toggleMergeOther(id: string): void {
    const flow = this.flow();
    if (flow.kind !== 'merge') return;
    const others = flow.others.includes(id)
      ? flow.others.filter((o) => o !== id)
      : [...flow.others, id];
    this.flow.set({ ...flow, others });
  }

  protected setFlowName(name: string): void {
    const flow = this.flow();
    if (flow.kind === 'merge' || flow.kind === 'rename') this.flow.set({ ...flow, name });
  }

  protected finishMerge(): void {
    const flow = this.flow();
    if (flow.kind !== 'merge' || flow.others.length === 0 || !flow.name.trim()) return;
    const setup = this.store.setup();
    const merge = {
      id: newMuscleId(flow.name),
      name: flow.name.trim(),
      muscles: [flow.muscle.id, ...flow.others],
    };
    this.commit(
      { ...setup, merges: [...setup.merges, merge] },
      'done.merged',
      merge.name,
      merge.id,
    );
  }

  protected startRename(muscle: MuscleInfo): void {
    this.flow.set({ kind: 'rename', muscle, name: this.name(muscle) });
  }

  protected finishRename(): void {
    const flow = this.flow();
    if (flow.kind !== 'rename' || !flow.name.trim()) return;
    const name = flow.name.trim();
    const id = flow.muscle.id;
    const setup = this.store.setup();
    const next: MuscleSetup =
      flow.muscle.origin === 'merged'
        ? { ...setup, merges: setup.merges.map((m) => (m.id === id ? { ...m, name } : m)) }
        : { ...setup, names: { ...setup.names, [id]: name } };
    this.commit(next, 'done.renamed', name, id);
  }

  protected originalName(muscle: MuscleInfo): void {
    const setup = this.store.setup();
    const { [muscle.id]: _, ...names } = setup.names;
    this.commit({ ...setup, names }, 'done.renamed', this.nameOf(muscle.id), muscle.id);
  }

  protected hide(muscle: MuscleInfo): void {
    const setup = this.store.setup();
    this.selected.set(null);
    this.commit(
      { ...setup, hidden: [...setup.hidden, muscle.id] },
      'done.hidden',
      this.name(muscle),
    );
  }

  protected show(muscle: MuscleInfo): void {
    const setup = this.store.setup();
    this.commit(
      { ...setup, hidden: setup.hidden.filter((id) => id !== muscle.id) },
      'done.shown',
      this.name(muscle),
    );
  }

  protected remove(muscle: MuscleInfo): void {
    const setup = this.store.setup();
    this.selected.set(null);
    this.commit(
      withoutIds({ ...setup, added: setup.added.filter((id) => id !== muscle.id) }, [muscle.id]),
      'done.removed',
      this.name(muscle),
    );
  }

  protected unsplit(part: MuscleInfo): void {
    const whole = part.part_of;
    if (!whole) return;
    const setup = this.store.setup();
    const parts = partsOf(this.store.catalog(), whole).map((p) => p.id);
    this.selected.set(null);
    this.commit(
      withoutIds({ ...setup, splits: setup.splits.filter((id) => id !== whole) }, parts),
      'done.unsplit',
      this.nameOf(whole),
    );
  }

  protected unmerge(merged: MuscleInfo): void {
    const setup = this.store.setup();
    this.selected.set(null);
    this.commit(
      withoutIds({ ...setup, merges: setup.merges.filter((m) => m.id !== merged.id) }, [merged.id]),
      'done.unmerged',
      this.name(merged),
    );
  }

  protected reset(): void {
    if (confirm(this.i18n.t('customize.resetConfirm'))) {
      this.commit(
        { added: [], splits: [], merges: [], hidden: [], names: {}, weights: {} },
        'done.reset',
        '',
      );
    }
  }

  protected undo(): void {
    const toast = this.toast();
    if (!toast) return;
    this.toast.set(null);
    this.store.save(toast.before).subscribe();
  }

  /** Saves a new setup, says what changed, offers to undo it, and shows the muscle. */
  private commit(next: MuscleSetup, key: TranslationKey, name: string, show?: string): void {
    const before = this.store.setup();
    this.saving.set(true);
    this.failed.set(false);
    this.store.save(next).subscribe({
      next: () => {
        this.saving.set(false);
        this.flow.set({ kind: 'idle' });
        if (show) this.selected.set(show);
        this.toast.set({ key, name, before });
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => this.toast.set(null), 7000);
      },
      error: () => {
        this.saving.set(false);
        this.failed.set(true);
        this.store.setup.set(before);
      },
    });
  }

  private scrollTo(target: ElementRef<HTMLElement> | undefined, block: ScrollLogicalPosition) {
    queueMicrotask(() => target?.nativeElement.scrollIntoView({ behavior: 'smooth', block }));
  }
}

/** A setup with an optional muscle added, and shown if it had been hidden. */
function withAdded(setup: MuscleSetup, id: string): MuscleSetup {
  return {
    ...setup,
    added: setup.added.includes(id) ? setup.added : [...setup.added, id],
    hidden: setup.hidden.filter((h) => h !== id),
  };
}

/** A setup without any mention of these muscles: they are gone from the list. */
function withoutIds(setup: MuscleSetup, ids: string[]): MuscleSetup {
  const gone = new Set(ids);
  const keep = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => !gone.has(id)));
  return {
    ...setup,
    hidden: setup.hidden.filter((id) => !gone.has(id)),
    names: keep(setup.names),
    weights: keep(setup.weights),
  };
}
