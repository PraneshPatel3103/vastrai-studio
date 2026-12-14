# Asset attribution & rights

| Path | Source | Licence |
|---|---|---|
| `/studios/*.svg` | Original vector gradients created for VastrAI Studio | Same as the app (AGPL-3.0); you may also treat them as CC0 |
| `/frames/*.svg` | Original vector frames created for VastrAI Studio | CC0 |
| `/mannequins/*.svg` | Original vector drawings created for VastrAI Studio | CC0 |
| `/icons/*` | Original app icon | CC0 |
| `/models/ethnic-*.jpg` | AI-generated fictional people (not real persons) made with **FLUX.1-schnell** by Black Forest Labs, via Hugging Face Inference Providers, using `scripts/generate-model-photos.mjs` (Dec 2026). | Model weights: Apache-2.0, outputs usable commercially. Images: owned by the operator |
| `/bg-removal/*` | `@imgly/background-removal-data` model + ONNX Runtime WASM (copied at install) | AGPL-3.0 (IMG.LY), MIT (ONNX Runtime) |
| `/upi-qr.png` | Owner's own Google Pay UPI QR (patelpranesh95-5@okaxis) | Owner's own image |

## Rules for adding new assets
- Only original artwork, or artwork under **CC0**. No Canva elements, no Freepik/Envato
  items, no images found on Google.
- Add a row to this table for every new file or folder (source + licence + link).
- Real-person model photos need a signed model release; AI-generated ones must be fictional (see `/models/README.md`).
