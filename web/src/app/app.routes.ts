import { Routes } from '@angular/router';

import { DashboardPage } from './features/dashboard/dashboard';
import { ExercisesPage } from './features/exercises/exercises';
import { MusclePage } from './features/muscle/muscle-page';
import { RoutinesPage } from './features/routines/routines-page';

/** Loaded when opened: only this page needs drag and drop. */
const goalsPage = () => import('./features/goals/goals-page').then((m) => m.GoalsPage);

export const routes: Routes = [
  { path: '', component: DashboardPage },
  { path: 'muscles', component: MusclePage },
  { path: 'muscles/:muscle', component: MusclePage },
  { path: 'goals', loadComponent: goalsPage },
  { path: 'routines', component: RoutinesPage },
  { path: 'exercises', component: ExercisesPage },
  { path: 'demo', component: DashboardPage, data: { demo: true } },
  { path: 'demo/muscles', component: MusclePage, data: { demo: true } },
  { path: 'demo/muscles/:muscle', component: MusclePage, data: { demo: true } },
  { path: 'demo/goals', loadComponent: goalsPage, data: { demo: true } },
  { path: 'demo/routines', component: RoutinesPage, data: { demo: true } },
  { path: 'demo/exercises', component: ExercisesPage, data: { demo: true } },
  { path: '**', redirectTo: '' },
];
