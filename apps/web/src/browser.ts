/** Safari, and every browser on an iPhone or iPad. */
export const isWebKit = navigator.vendor.startsWith('Apple');

/**
 * Calls back whenever fonts have arrived. Safari has no `loadingdone` event, but in every browser
 * `ready` is a new promise for each loading. Returns how to stop it.
 */
export function onFontsLoaded(callback: () => void) {
  const { fonts } = document;
  let on = true;
  const loading = () => void fonts.ready.then(() => on && callback());
  if (fonts.status === 'loading') loading();
  fonts.addEventListener('loading', loading);
  return () => {
    on = false;
    fonts.removeEventListener('loading', loading);
  };
}
