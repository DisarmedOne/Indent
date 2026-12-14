// Shown instead of a Pro-only screen. The app's main process decides what is locked.
import { h } from './ui.js';
import { t } from './i18n.js';

export function proWall(openPricing) {
  document.querySelector('dialog.prowall')?.close();
  const dialog = h(
    'dialog.namestep.prowall',
    { 'aria-labelledby': 'pro-title', onkeydown: (e) => e.stopPropagation(), onclose: () => dialog.remove() },
    h(
      'form',
      { method: 'dialog' },
      h('h2.h2', { id: 'pro-title' }, t('Part of Steelfable Pro')),
      h('p.small', {}, t('Lessons after the first unit and the Playground come with Steelfable Pro. Finished lessons stay open, and review stays free.')),
      h('div.row', {}, h('button.btn', { type: 'button', onclick: () => (openPricing(), dialog.close()) }, t('See plans')), h('button.link.quiet', { type: 'submit' }, t('Not now'))),
    ),
  );
  document.body.append(dialog);
  dialog.showModal();
}
