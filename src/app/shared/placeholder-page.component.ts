import { Component, input } from '@angular/core';

@Component({
  selector: 'app-placeholder-page',
  standalone: true,
  template: `
    <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
      <h1 class="text-xl font-semibold text-slate-900 dark:text-white">{{ title() }}</h1>
      <p class="mt-2 text-sm text-slate-500 dark:text-slate-400">{{ description() }}</p>
    </div>
  `,
})
export class PlaceholderPageComponent {
  readonly title = input<string>('Module');
  readonly description = input<string>('Scheduled in upcoming roadmap phase.');
}
