/**
 * What browsers from 2021 lack and the website uses. Phones without updates keep such browsers
 * (iOS 15.4, Android 6 and older); vite.config.ts names them as the oldest that are supported.
 */
Object.hasOwn ??= (object: object, key: PropertyKey) =>
  Object.prototype.hasOwnProperty.call(object, key);

Array.prototype.at ??= function at<T>(this: T[], index: number) {
  return this[index < 0 ? this.length + index : index];
};

AbortSignal.timeout ??= (milliseconds: number) => {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), milliseconds);
  return controller.signal;
};

export {};
