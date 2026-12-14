# Model presets (`/public/models/`)

AI Model Try-On puts the customer's garment on one of these preset model photos.
`models.json` lists them (id, label, category `ethnic`/`western`, file).

## Current presets
| File | Source | Licence |
|---|---|---|
| `ethnic-kurta-anika.jpg`, `ethnic-salwar-priya.jpg`, `ethnic-saree-meera.jpg` | AI-generated, fictional women, not real persons. Made with **FLUX.1-schnell** (Black Forest Labs) through Hugging Face Inference Providers by `scripts/generate-model-photos.mjs`. | FLUX.1-schnell is Apache-2.0; its outputs may be used commercially. |

Western presets are not generated yet (the HF inference quota ran out). Run
`HF_TOKEN=... node scripts/generate-model-photos.mjs western-dress-riya` (and the other
western ids) to make them, pick the best seed, and add it here.

## Rules for new photos
1. **AI-generated:** only from a model whose licence allows commercial use of outputs
   (e.g. FLUX.1-schnell, Apache-2.0). Never prompt for a real or famous person's likeness.
   Check faces and hands, and regenerate anything that looks wrong.
2. **Real people:** only with a signed **model release** allowing commercial use, or from
   your own licensed shoot. Keep the releases somewhere safe (not in this repo).
3. Never use Google Images, Instagram, Pinterest, Canva or stock photos without a licence.

Photo spec: full-body, front-facing, plain light background, about 768×1152, JPG/WebP under 600 KB.
