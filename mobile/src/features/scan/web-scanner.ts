import { Platform } from 'react-native';

/**
 * Web only: expo-camera reads QR codes with a WebAssembly decoder that it would
 * otherwise download from a CDN on first use. We ship the .wasm with the app and
 * warm it up at startup, so scanning also works on web after going offline.
 */
export function prepareWebScanner() {
  if (Platform.OS !== 'web') return;
  // Same specifier expo-camera uses, so the chunk is loaded (and cached) now, not at first scan.
  import('barcode-detector')
    .then(({ prepareZXingModule }) =>
      prepareZXingModule({
        overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? '/zxing_reader.wasm' : prefix + path) },
        fireImmediately: true,
      }),
    )
    .catch(() => undefined);
}
