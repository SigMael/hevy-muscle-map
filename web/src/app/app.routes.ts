import { Routes } from '@angular/router';

import { DashboardPage } from './features/dashboard/dashboard';
import { ExercisesPage } from './features/exercises/exercises';

export const routes: Routes = [
  { path: '', component: DashboardPage },
  { path: 'exercises', component: ExercisesPage },
  { path: 'demo', component: DashboardPage, data: { demo: true } },
  { path: 'demo/exercises', component: ExercisesPage, data: { demo: true } },
  { path: '**', redirectTo: '' },
];
