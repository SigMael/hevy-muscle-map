import { Routes } from '@angular/router';

import { ExercisesPage } from './features/exercises/exercises';
import { MusclePage } from './features/muscle/muscle-page';
import { RoutinesPage } from './features/routines/routines-page';

/** Loaded when opened: the app starts on the routines. */
const goalsPage = () => import('./features/goals/goals-page').then((m) => m.GoalsPage);
const changesPage = () => import('./features/changes/changes-page').then((m) => m.ChangesPage);
const sessionsPage = () => import('./features/dashboard/dashboard').then((m) => m.DashboardPage);

export const routes: Routes = [
  { path: '', component: RoutinesPage },
  { path: 'goals', loadComponent: goalsPage },
  { path: 'changes', loadComponent: changesPage },
  { path: 'sessions', loadComponent: sessionsPage },
  { path: 'muscles', component: MusclePage },
  { path: 'muscles/:muscle', component: MusclePage },
  { path: 'exercises', component: ExercisesPage },
  { path: 'demo', component: RoutinesPage, data: { demo: true } },
  { path: 'demo/goals', loadComponent: goalsPage, data: { demo: true } },
  { path: 'demo/changes', loadComponent: changesPage, data: { demo: true } },
  { path: 'demo/sessions', loadComponent: sessionsPage, data: { demo: true } },
  { path: 'demo/muscles', component: MusclePage, data: { demo: true } },
  { path: 'demo/muscles/:muscle', component: MusclePage, data: { demo: true } },
  { path: 'demo/exercises', component: ExercisesPage, data: { demo: true } },
  // Where the routines were.
  { path: 'demo/routines', redirectTo: 'demo' },
  { path: '**', redirectTo: '' },
];
