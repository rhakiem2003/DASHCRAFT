# Tesseract runtime assets

These pinned browser assets are served from the Dashcraft origin so OCR does not fetch its worker, WebAssembly core, or language model from an external CDN.

- Worker: `tesseract.js` 7.0.0, Apache-2.0.
- LSTM WebAssembly builds: `tesseract.js-core` 7.0.0, Apache-2.0.
- English model: `@tesseract.js-data/eng` 1.0.0, `4.0.0_best_int`. The package is MIT-licensed; its integerized LSTM model originates from Tesseract's `tessdata_best`, licensed Apache-2.0.

The bundled core files embed their WebAssembly binaries. The relaxed-SIMD, SIMD, and baseline LSTM builds let Tesseract choose the best supported browser build. See [licenses/Apache-2.0.txt](licenses/Apache-2.0.txt).

Sources:

- https://github.com/naptha/tesseract.js
- https://github.com/naptha/tesseract.js-core
- https://www.npmjs.com/package/@tesseract.js-data/eng
- https://github.com/tesseract-ocr/tessdata_best
