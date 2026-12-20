import { HttpErrorResponse, httpResource } from '@angular/common/http';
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
import { RouterLink } from '@angular/router';

import { I18n, TranslatePipe, TranslationKey } from '../../core/i18n';
import { layoutOf } from '../../core/figure-layout';
import {
  AddedMuscle,
  Library,
  MuscleInfo,
  MuscleLine,
  MuscleSetup,
  MuscleWeights,
  Part,
  Point,
  Region,
} from '../../core/models';
import { REGIONS, shortName } from '../../core/muscles';
import { MyMusclesStore, listMuscles, newMuscleId } from '../../core/my-muscles';
import { prefersDark } from '../../core/theme';
import { ExerciseWeights } from '../../shared/exercise-weights';
import { ConnectPanel } from '../connect/connect';
import { Body3d } from '../dashboard/body-3d';
import { defaultSeeds } from '../dashboard/body-3d.regions';
import { ADD_PRESETS, AddPreset, MERGE_PRESETS, SPLIT_PRESETS } from './presets';

/** What the page is in the middle of. */
type Flow =
  | { kind: 'idle' }
  | {
      kind: 'add';
      step: 'choose' | 'place' | 'exercises';
      draft: AddedMuscle;
      suggested: Set<string>;
      preset: AddPreset | null;
    }
  | {
      kind: 'split';
      muscle: MuscleInfo;
      step: 'parts' | 'place';
      parts: Part[];
      active: number;
      editing: boolean;
    }
  | { kind: 'merge'; muscle: MuscleInfo; others: string[]; name: string }
  | { kind: 'rename'; muscle: MuscleInfo; name: string }
  | { kind: 'move'; draft: AddedMuscle }
  | { kind: 'exercises'; draft: AddedMuscle };

const OWN = { light: '#257de0', lightAlt: '#0f4a96', dark: '#338ced', darkAlt: '#84b9f3' };
const BASE = { light: '#b9cfeb', dark: '#38506e' };

/**
 * Where the user shapes their own muscle list, on the figure: add a muscle by tapping where it
 * is, split one by tapping where each part is, merge, rename or hide. Every change is saved
 * at once, can be undone, and every page then counts in the new list.
 */
@Component({
  selector: 'app-customize-page',
  imports: [TranslatePipe, RouterLink, ConnectPanel, Body3d, ExerciseWeights],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customize-page.html',
  styleUrl: './customize-page.css',
})
export class CustomizePage {
  /** Set by the `/demo/...` route: changes stay on screen, nothing is saved. */
  readonly demo = input(false);

  protected readonly i18n = inject(I18n);
  protected readonly store = inject(MyMusclesStore);
  private readonly dark = prefersDark();
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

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

  /** The setup with the change being made, to preview it on the figure. */
  protected readonly preview = computed<MuscleSetup>(() => {
    const setup = this.store.setup();
    const flow = this.flow();
    switch (flow.kind) {
      case 'add':
        return flow.step === 'choose' ? setup : { ...setup, added: [...setup.added, flow.draft] };
      case 'move':
      case 'exercises':
        return {
          ...setup,
          added: setup.added.map((a) => (a.id === flow.draft.id ? flow.draft : a)),
        };
      case 'split': {
        const others = setup.splits.filter((s) => s.muscle !== flow.muscle.id);
        return { ...setup, splits: [...others, { muscle: flow.muscle.id, parts: flow.parts }] };
      }
      case 'merge':
        return flow.others.length === 0
          ? setup
          : {
              ...setup,
              merges: [
                ...setup.merges,
                { id: 'preview-merge', name: flow.name, muscles: [flow.muscle.id, ...flow.others] },
              ],
            };
      default:
        return setup;
    }
  });
  protected readonly layout = computed(() => layoutOf(this.preview()));
  /** The list as it will be: the user's muscles in the order pages show them. */
  protected readonly muscles = computed(() => listMuscles(this.store.base(), this.preview()));
  protected readonly lines = computed<MuscleLine[]>(() =>
    this.muscles().map((m) => ({ ...m, sets_per_week: 0, estimated_share: 0 })),
  );
  /**
   * The user's own muscles in the accent colour, two shades in turn so neighbouring parts
   * stand apart; the referential's in a quiet one.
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
  /** What glows on the figure: the muscle being placed, or the one picked. */
  protected readonly highlighted = computed(() => {
    const flow = this.flow();
    if (flow.kind === 'add' || flow.kind === 'move' || flow.kind === 'exercises')
      return flow.draft.id;
    if (flow.kind === 'split') return flow.parts[flow.active]?.id ?? null;
    if (flow.kind === 'merge') return flow.others.length ? 'preview-merge' : flow.muscle.id;
    return this.selected();
  });
  protected readonly placing = computed(() => {
    const flow = this.flow();
    return (
      (flow.kind === 'add' && flow.step === 'place') ||
      (flow.kind === 'split' && flow.step === 'place') ||
      flow.kind === 'move'
    );
  });
  /** The added muscle being placed, for the bar over the figure. */
  protected readonly placeDraft = computed(() => {
    const flow = this.flow();
    return (flow.kind === 'add' && flow.step === 'place') || flow.kind === 'move'
      ? flow.draft
      : null;
  });
  protected readonly splitPlacing = computed(() => {
    const flow = this.flow();
    return flow.kind === 'split' && flow.step === 'place' ? flow : null;
  });
  protected readonly regions = computed(() =>
    REGIONS.map((region) => ({
      region,
      muscles: this.muscles().filter((m) => m.region === region),
    })).filter((group) => group.muscles.length > 0),
  );
  protected readonly hiddenMuscles = computed(() => {
    const setup = this.store.setup();
    const all = listMuscles(this.store.base(), { ...setup, hidden: [] });
    return all.filter((m) => setup.hidden.includes(m.id));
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

  /** The exercise library, fetched when the user picks exercises for a muscle. */
  private readonly wantsLibrary = computed(() => {
    const flow = this.flow();
    return (flow.kind === 'add' && flow.step === 'exercises') || flow.kind === 'exercises';
  });
  protected readonly library = httpResource<Library>(() =>
    this.wantsLibrary()
      ? this.demo()
        ? 'demo/exercises-52.json'
        : 'api/exercises?weeks=52'
      : undefined,
  );
  protected readonly libraryExercises = computed(() =>
    this.library.hasValue() ? this.library.value().exercises : [],
  );

  protected readonly addPresets = ADD_PRESETS;

  constructor() {
    effect(() => this.store.use(this.demo()));
    effect(() => {
      // Suggested exercises of a preset, once the library is there to find them by title.
      const flow = this.flow();
      const exercises = this.libraryExercises();
      if (flow.kind !== 'add' || !flow.preset || exercises.length === 0 || flow.suggested.size > 0)
        return;
      const byTitle = new Map(exercises.map((e) => [e.title, e.template_id]));
      const weights: MuscleWeights = {};
      for (const [title, weight] of flow.preset.exercises) {
        const id = byTitle.get(title);
        if (id) weights[id] = weight;
      }
      if (Object.keys(weights).length === 0) return;
      this.flow.set({
        ...flow,
        draft: { ...flow.draft, exercises: { ...weights, ...flow.draft.exercises } },
        suggested: new Set(Object.keys(weights)),
      });
    });
  }

  // Names

  protected name(muscle: MuscleInfo): string {
    return shortName(muscle, this.i18n.lang());
  }

  protected nameOf(id: string): string {
    const muscle = listMuscles(this.store.base(), { ...this.preview(), hidden: [] }).find(
      (m) => m.id === id,
    );
    return muscle ? this.name(muscle) : id;
  }

  protected presetName(preset: AddPreset): string {
    return preset.name[this.i18n.lang()];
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

  // Selecting

  protected select(id: string | null): void {
    if (this.flow().kind !== 'idle') return;
    this.selected.set(id);
    if (id)
      queueMicrotask(() =>
        this.panel()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
      );
  }

  protected cancel(): void {
    this.flow.set({ kind: 'idle' });
  }

  // Adding

  protected startAdd(): void {
    this.selected.set(null);
    this.flow.set({
      kind: 'add',
      step: 'choose',
      preset: null,
      suggested: new Set(),
      draft: {
        id: newMuscleId('muscle'),
        name: '',
        region: 'chest',
        hevy_group: 'chest',
        place: { at: [-0.12, 1.2, 0.07], radius: 0.04, both_sides: true },
        exercises: {},
      },
    });
  }

  protected choosePreset(preset: AddPreset): void {
    const name = this.presetName(preset);
    this.flow.set({
      kind: 'add',
      step: 'place',
      preset,
      suggested: new Set(),
      draft: {
        id: newMuscleId(preset.name.en),
        name,
        region: preset.region,
        hevy_group: preset.hevyGroup,
        place: { at: preset.at, radius: preset.radius, both_sides: true },
        exercises: {},
      },
    });
  }

  protected chooseOwn(name: string): void {
    const flow = this.flow();
    if (flow.kind !== 'add' || !name.trim()) return;
    this.flow.set({
      ...flow,
      step: 'place',
      draft: { ...flow.draft, id: newMuscleId(name), name: name.trim() },
    });
  }

  protected pointed(event: { at: Point; region: string }): void {
    const flow = this.flow();
    const base = this.store.base().find((m) => m.id === event.region);
    if ((flow.kind === 'add' && flow.step === 'place') || flow.kind === 'move') {
      const draft = { ...flow.draft, place: { ...flow.draft.place, at: event.at } };
      // A muscle of one's own takes the body region and Hevy group of where it was put.
      if (flow.kind === 'add' && !flow.preset && base) {
        draft.region = base.region;
        draft.hevy_group = base.hevy_group;
      }
      this.flow.set({ ...flow, draft });
    } else if (flow.kind === 'split' && flow.step === 'place') {
      const parts = flow.parts.map((p, i) => (i === flow.active ? { ...p, seed: event.at } : p));
      this.flow.set({ ...flow, parts, active: (flow.active + 1) % parts.length });
    }
  }

  protected setRadius(radius: number): void {
    const flow = this.flow();
    if (flow.kind === 'add' || flow.kind === 'move') {
      this.flow.set({ ...flow, draft: { ...flow.draft, place: { ...flow.draft.place, radius } } });
    }
  }

  protected setBothSides(both: boolean): void {
    const flow = this.flow();
    if (flow.kind === 'add' || flow.kind === 'move') {
      this.flow.set({
        ...flow,
        draft: { ...flow.draft, place: { ...flow.draft.place, both_sides: both } },
      });
    }
  }

  protected toExercises(): void {
    const flow = this.flow();
    if (flow.kind === 'add') this.flow.set({ ...flow, step: 'exercises' });
  }

  protected setWeights(weights: MuscleWeights): void {
    const flow = this.flow();
    if (flow.kind === 'add' || flow.kind === 'exercises') {
      this.flow.set({ ...flow, draft: { ...flow.draft, exercises: weights } });
    }
  }

  protected finishAdd(): void {
    const flow = this.flow();
    if (flow.kind !== 'add') return;
    const setup = this.store.setup();
    this.commit({ ...setup, added: [...setup.added, flow.draft] }, 'done.added', flow.draft.name);
  }

  protected finishAdded(): void {
    const flow = this.flow();
    if (flow.kind !== 'move' && flow.kind !== 'exercises') return;
    const setup = this.store.setup();
    this.commit(
      { ...setup, added: setup.added.map((a) => (a.id === flow.draft.id ? flow.draft : a)) },
      'done.updated',
      flow.draft.name,
    );
  }

  // Changing a muscle of the list

  protected startSplit(muscle: MuscleInfo): void {
    const preset = SPLIT_PRESETS[muscle.id];
    const count = preset?.parts.length ?? 2;
    const seeds = preset?.parts.map((p) => p.seed) ?? defaultSeeds(muscle.id, count);
    const parts: Part[] = Array.from({ length: count }, (_, i) => {
      const name = preset?.parts[i].name[this.i18n.lang()] ?? `${this.name(muscle)} ${i + 1}`;
      return { id: newMuscleId(name), name, seed: seeds[i], exercises: {} };
    });
    this.flow.set({ kind: 'split', muscle, step: 'parts', parts, active: 0, editing: false });
  }

  /** Places the parts of a muscle already split again. */
  protected editSplit(part: MuscleInfo): void {
    const split = this.store.setup().splits.find((s) => s.parts.some((p) => p.id === part.id));
    const muscle = this.store.base().find((m) => m.id === split?.muscle);
    if (!split || !muscle) return;
    this.flow.set({
      kind: 'split',
      muscle,
      step: 'place',
      parts: split.parts,
      active: 0,
      editing: true,
    });
  }

  protected setPartCount(count: number): void {
    const flow = this.flow();
    if (flow.kind !== 'split') return;
    const seeds = defaultSeeds(flow.muscle.id, count);
    const parts = Array.from({ length: count }, (_, i) => {
      const existing = flow.parts[i];
      if (existing && flow.parts.length === count) return existing;
      const name = existing?.name ?? `${this.name(flow.muscle)} ${i + 1}`;
      return { id: existing?.id ?? newMuscleId(name), name, seed: seeds[i], exercises: {} };
    });
    this.flow.set({ ...flow, parts, active: 0 });
  }

  protected renamePart(index: number, name: string): void {
    const flow = this.flow();
    if (flow.kind !== 'split') return;
    this.flow.set({ ...flow, parts: flow.parts.map((p, i) => (i === index ? { ...p, name } : p)) });
  }

  protected toPlaceParts(): void {
    const flow = this.flow();
    if (flow.kind === 'split') this.flow.set({ ...flow, step: 'place', active: 0 });
  }

  protected activatePart(index: number): void {
    const flow = this.flow();
    if (flow.kind === 'split') this.flow.set({ ...flow, active: index });
  }

  protected finishSplit(): void {
    const flow = this.flow();
    if (flow.kind !== 'split' || flow.parts.some((p) => !p.name.trim())) return;
    const setup = this.store.setup();
    const splits = setup.splits.filter((s) => s.muscle !== flow.muscle.id);
    this.commit(
      { ...setup, splits: [...splits, { muscle: flow.muscle.id, parts: flow.parts }] },
      flow.editing ? 'done.updated' : 'done.split',
      this.name(flow.muscle),
    );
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

  /** The referential's muscles of the same region that are still whole and unmerged. */
  protected mergeCandidates(muscle: MuscleInfo): MuscleInfo[] {
    return listMuscles(this.store.base(), this.store.setup()).filter(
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
    if (flow.kind === 'add') this.flow.set({ ...flow, draft: { ...flow.draft, name } });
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
    this.commit({ ...setup, merges: [...setup.merges, merge] }, 'done.merged', merge.name);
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
    const next: MuscleSetup = {
      ...setup,
      added: setup.added.map((a) => (a.id === id ? { ...a, name } : a)),
      splits: setup.splits.map((s) => ({
        ...s,
        parts: s.parts.map((p) => (p.id === id ? { ...p, name } : p)),
      })),
      merges: setup.merges.map((m) => (m.id === id ? { ...m, name } : m)),
      names:
        flow.muscle.origin === 'referential' || flow.muscle.renamed
          ? { ...setup.names, [id]: name }
          : setup.names,
    };
    this.commit(next, 'done.renamed', name);
  }

  protected originalName(muscle: MuscleInfo): void {
    const setup = this.store.setup();
    const { [muscle.id]: _, ...names } = setup.names;
    this.commit({ ...setup, names }, 'done.renamed', this.nameOf(muscle.id));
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
      withoutIds({ ...setup, added: setup.added.filter((a) => a.id !== muscle.id) }, [muscle.id]),
      'done.removed',
      this.name(muscle),
    );
  }

  protected unsplit(part: MuscleInfo): void {
    const setup = this.store.setup();
    const split = setup.splits.find((s) => s.parts.some((p) => p.id === part.id));
    if (!split) return;
    this.selected.set(null);
    this.commit(
      withoutIds(
        { ...setup, splits: setup.splits.filter((s) => s !== split) },
        split.parts.map((p) => p.id),
      ),
      'done.unsplit',
      this.nameOf(split.muscle),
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

  protected move(muscle: MuscleInfo): void {
    const added = this.store.setup().added.find((a) => a.id === muscle.id);
    if (added) this.flow.set({ kind: 'move', draft: added });
  }

  protected editExercises(muscle: MuscleInfo): void {
    const added = this.store.setup().added.find((a) => a.id === muscle.id);
    if (added) this.flow.set({ kind: 'exercises', draft: added });
  }

  protected reset(): void {
    if (confirm(this.i18n.t('customize.resetConfirm'))) {
      this.commit({ added: [], splits: [], merges: [], hidden: [], names: {} }, 'done.reset', '');
    }
  }

  protected undo(): void {
    const toast = this.toast();
    if (!toast) return;
    this.toast.set(null);
    this.store.save(toast.before).subscribe();
  }

  /** Saves a new setup, says what changed and offers to undo it. */
  private commit(next: MuscleSetup, key: TranslationKey, name: string): void {
    const before = this.store.setup();
    this.saving.set(true);
    this.failed.set(false);
    this.store.save(next).subscribe({
      next: () => {
        this.saving.set(false);
        this.flow.set({ kind: 'idle' });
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
}

/** A setup without any mention of these muscles: they are gone. */
function withoutIds(setup: MuscleSetup, ids: string[]): MuscleSetup {
  const gone = new Set(ids);
  return {
    ...setup,
    hidden: setup.hidden.filter((id) => !gone.has(id)),
    names: Object.fromEntries(Object.entries(setup.names).filter(([id]) => !gone.has(id))),
  };
}
