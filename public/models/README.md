# Model presets (`/public/models/`)

AI Model Try-On puts the customer's garment on one of these preset model photos.

**Legal requirement:** every photo here must be either
1. a photo of a person who has signed a **model release** allowing commercial use
   (advertising / product catalogues) by you, or
2. from your **own licensed shoot** where you own the rights.

Do **not** use photos from Google Images, Instagram, Pinterest, Canva, stock sites
without a commercial licence, or AI-generated faces of real people. Keep the signed
release PDFs somewhere safe (not in this repo).

## Adding a model
1. Export a full-body, front-facing photo, plain background, ~768×1024 px, JPG or WebP,
   under 600 KB. Save it here, e.g. `ethnic-anita.jpg`.
2. Add an entry to `models.json`:
   ```json
   { "id": "ethnic-anita", "label": "Anita (saree)", "category": "ethnic", "file": "/models/ethnic-anita.jpg" }
   ```
   `category` is `ethnic` or `western`. Omit `"placeholder"` (or set it to `false`).
3. Delete the placeholder entries and their `.svg` files once you have real photos.

The `.svg` silhouettes shipped here are **placeholders**: the UI shows them but
disables AI try-on for them, because the AI model needs a real photo.
