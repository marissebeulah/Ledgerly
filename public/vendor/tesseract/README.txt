Vendored OCR engine for the GCash balance screenshot reader
==========================================================

These files are served locally so Ledgerly never sends a screenshot to a
third-party service and can load the reader while offline (after the first use).

Sources (downloaded from jsDelivr):

- tesseract.js 7.0.0
  - tesseract.min.js
  - worker.min.js
  - LICENSE-tesseract.js.md
  - License: Apache-2.0
- tesseract.js-core 7.0.0
  - core/tesseract-core-lstm.wasm.js
  - LICENSE-tesseract.js-core.txt
  - License: Apache-2.0
- @tesseract.js-data/eng 1.0.0
  - lang/eng.traineddata.gz (4.0.0_best_int)
  - License: MIT

The app points Tesseract at these paths explicitly:

  workerPath: /vendor/tesseract/worker.min.js
  corePath:   /vendor/tesseract/core/tesseract-core-lstm.wasm.js
  langPath:   /vendor/tesseract/lang

The page Content-Security-Policy includes 'wasm-unsafe-eval' in script-src so
the WebAssembly core can compile. The worker is loaded from the same origin,
not a blob URL, so worker-src 'self' is enough.

To upgrade, replace the files with the same paths from the new package versions
and update this file. Keep the path versioned or shorten the /vendor/ cache
lifetime in src/worker.js if the worker script's response headers need to change.
