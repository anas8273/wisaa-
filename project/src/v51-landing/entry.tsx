import React, { startTransition } from 'react';
import { createRoot } from 'react-dom/client';
import './v51-island.css';
import { WisaaV51Landing } from './WisaaV51Landing';

function resolveAssetVer(): string {
  try {
    const u = new URL(import.meta.url);
    return u.searchParams.get('v') || '';
  } catch {
    return '';
  }
}

let mounted = false;

function mountLandingIsland(): void {
  if (mounted || typeof document === 'undefined') return;
  if (document.body?.dataset?.wisaaPage !== 'landing') return;
  const host = document.querySelector<HTMLElement>('[data-wisaa-v51-island]');
  if (!host || host.dataset.wisaaV51Mounted === '1') return;

  mounted = true;
  const existingInput = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    '#au-brief, [data-wisaa-v51-brief]'
  );
  const initialBrief = existingInput?.value?.trim() || '';
  const assetVer = host.dataset.assetVer || resolveAssetVer();

  host.dataset.wisaaV51Mounted = '1';
  const root = createRoot(host);
  startTransition(() => {
    root.render(<WisaaV51Landing assetVer={assetVer} initialBrief={initialBrief} />);
  });
}

// Script itself is deferred by site-client.js until after window.load + idle or first interaction.
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountLandingIsland, { once: true });
  } else {
    mountLandingIsland();
  }
}

export { mountLandingIsland };
