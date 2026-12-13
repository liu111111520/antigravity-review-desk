const ICONS = {
  claude:
    '<svg class="provider-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
    + '<g stroke="currentColor" stroke-width="2.15" stroke-linecap="round">'
    + '<line x1="14.55" y1="12.5" x2="22.4" y2="14"/>'
    + '<line x1="13.45" y1="14.15" x2="17.25" y2="19.8"/>'
    + '<line x1="11.5" y1="14.55" x2="10" y2="22.4"/>'
    + '<line x1="9.85" y1="13.45" x2="4.2" y2="17.25"/>'
    + '<line x1="9.45" y1="11.5" x2="1.6" y2="10"/>'
    + '<line x1="10.55" y1="9.85" x2="6.75" y2="4.2"/>'
    + '<line x1="12.5" y1="9.45" x2="14" y2="1.6"/>'
    + '<line x1="14.15" y1="10.55" x2="19.8" y2="6.75"/>'
    + '</g><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>',
  gemini:
    '<svg class="provider-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'
    + '<path d="M12 1.8C12.8 7.3 16.7 11.2 22.2 12C16.7 12.8 12.8 16.7 12 22.2C11.2 16.7 7.3 12.8 1.8 12C7.3 11.2 11.2 7.3 12 1.8Z"/></svg>',
  codex:
    '<svg class="provider-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M14.75 13.59V6.35A4 4 0 0 0 6.78 5.83"/>'
    + '<path d="M14.75 13.59V6.35A4 4 0 0 0 6.78 5.83" transform="rotate(60 12 12)"/>'
    + '<path d="M14.75 13.59V6.35A4 4 0 0 0 6.78 5.83" transform="rotate(120 12 12)"/>'
    + '<path d="M14.75 13.59V6.35A4 4 0 0 0 6.78 5.83" transform="rotate(180 12 12)"/>'
    + '<path d="M14.75 13.59V6.35A4 4 0 0 0 6.78 5.83" transform="rotate(240 12 12)"/>'
    + '<path d="M14.75 13.59V6.35A4 4 0 0 0 6.78 5.83" transform="rotate(300 12 12)"/>'
    + "</svg>",
};

export function providerIconSvg(provider) {
  return ICONS[provider] || ICONS.claude;
}

export function applyProviderIcon(el, provider) {
  if (!el) return;
  const key = ICONS[provider] ? provider : "claude";
  if (el.dataset.iconProvider === key) return;
  el.dataset.iconProvider = key;
  el.innerHTML = ICONS[key];
}
