# Invoice Register

GitHub Pages browser-only trial. Open the published site or use a local HTTP server (do not open via file://).

- PDF text extraction and English OCR run in the browser, not through a cloud AI service.
- Record and attachment storage uses local IndexedDB. Files and invoice data are NOT committed to GitHub or synced.
- Download a JSON backup (including files) or export the filtered register to XLSX. Store backups safely; they contain invoice data in readable form.
- Do not use a shared browser profile for confidential invoices. Clearing browser website data or reinstalling the app can erase saved records.
- Expected deployment: Settings → Pages → Deploy from a branch → main / (root).
- To migrate to NAS: replace the local storage adapter after exporting a backup; retain the same UI.
- Vendor assets: PDF.js, Tesseract.js, Tesseract.js-core and English Tesseract language model. Licenses are included under assets/licenses and respective asset folders.
