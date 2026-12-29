import { inject } from '@angular/core';
import { type CanMatchFn, type Routes } from '@angular/router';
import { RuntimeModeService } from './core/services/runtime-mode.service';

const directModeOnly: CanMatchFn = () => inject(RuntimeModeService).isDirect();
const hostedModeOnly: CanMatchFn = () => inject(RuntimeModeService).isHosted();

export const routes: Routes = [
  {
    path: '',
    canMatch: [directModeOnly],
    loadComponent: () =>
      import('./features/direct/direct-home.component').then((m) => m.DirectHomeComponent),
  },
  {
    path: '',
    canMatch: [hostedModeOnly],
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'inbox',
    canMatch: [directModeOnly],
    loadComponent: () =>
      import('./features/direct/direct-inbox.component').then((m) => m.DirectInboxComponent),
  },
  {
    path: 'settings',
    canMatch: [directModeOnly],
    loadComponent: () =>
      import('./features/direct/direct-settings.component').then((m) => m.DirectSettingsComponent),
  },
  {
    path: 'devices',
    canMatch: [hostedModeOnly],
    loadComponent: () =>
      import('./features/devices/devices.component').then((m) => m.DevicesComponent),
  },
  {
    path: 'transfers',
    canMatch: [hostedModeOnly],
    loadComponent: () =>
      import('./features/transfers/transfers.component').then((m) => m.TransfersComponent),
  },
  {
    path: 'library',
    canMatch: [hostedModeOnly],
    loadComponent: () =>
      import('./features/library/public-library.component').then((m) => m.PublicLibraryComponent),
  },
  {
    path: 'network',
    redirectTo: 'settings/network',
    pathMatch: 'full',
  },
  {
    path: 'admin',
    redirectTo: 'settings/admin',
    pathMatch: 'full',
  },
  {
    path: 'settings',
    canMatch: [hostedModeOnly],
    loadComponent: () =>
      import('./features/settings/settings.component').then((m) => m.SettingsComponent),
  },
  {
    path: 'settings/network',
    canMatch: [hostedModeOnly],
    loadComponent: () =>
      import('./features/network/network-setup.component').then((m) => m.NetworkSetupComponent),
  },
  {
    path: 'settings/admin',
    canMatch: [hostedModeOnly],
    loadComponent: () =>
      import('./features/admin/admin.component').then((m) => m.AdminComponent),
  },
  { path: '**', redirectTo: '' },
];
