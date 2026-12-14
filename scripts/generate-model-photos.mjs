// Generates AI model preset photos (fictional Indian women, no real person)
// with FLUX.1-schnell (Apache-2.0: outputs may be used commercially) through
// Hugging Face Inference Providers.
//
//   HF_TOKEN=hf_xxx node scripts/generate-model-photos.mjs            # all models, 3 seeds each
//   HF_TOKEN=hf_xxx node scripts/generate-model-photos.mjs kurta-anika  # one model
//
// Candidates are written to model-candidates/<id>-<seed>.jpg for review.
// The chosen ones are copied to public/models/<id>.jpg and listed in models.json.
import { InferenceClient } from "@huggingface/inference";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const token = process.env.HF_TOKEN;
if (!token) {
  console.error("Set HF_TOKEN (a Hugging Face token with 'Make calls to Inference Providers').");
  process.exit(1);
}

const STYLE =
  "photorealistic full-body fashion catalogue photo, entire figure visible from head to feet with space above head and below feet, " +
  "standing straight facing the camera, neutral relaxed pose, arms relaxed down at her sides, hands open and natural, " +
  "plain light grey seamless studio backdrop, soft even studio lighting, sharp focus, natural skin texture, realistic proportions, " +
  "85mm lens, eye level, no text, no logo, no jewellery covering the clothes";

export const MODELS = [
  {
    id: "ethnic-kurta-anika",
    label: "Anika (kurta)",
    category: "ethnic",
    prompt: "a 26 year old Indian woman with medium brown skin and long black hair tied back, wearing a plain solid mustard-yellow straight cotton kurta reaching the knees with white churidar leggings and simple flat sandals",
  },
  {
    id: "ethnic-saree-meera",
    label: "Meera (saree)",
    category: "ethnic",
    prompt: "a 31 year old Indian woman with wheatish skin and black hair in a neat bun, wearing a plain solid maroon georgette saree draped in the Nivi style with a matching plain blouse, pallu over the left shoulder",
  },
  {
    id: "ethnic-salwar-priya",
    label: "Priya (salwar)",
    category: "ethnic",
    prompt: "a 24 year old Indian woman with dusky brown skin and shoulder-length black hair, wearing a plain solid teal salwar kameez with a matching plain dupatta draped over one shoulder and flat juttis",
  },
  {
    id: "western-dress-riya",
    label: "Riya (dress)",
    category: "western",
    prompt: "a 25 year old Indian woman with light brown skin and wavy black shoulder-length hair, wearing a plain solid navy blue sleeveless midi dress and simple white sneakers",
  },
  {
    id: "western-top-sana",
    label: "Sana (top & jeans)",
    category: "western",
    prompt: "a 28 year old Indian woman with medium brown skin and straight black hair, wearing a plain fitted white half-sleeve t-shirt tucked into straight blue jeans and white sneakers",
  },
  {
    id: "western-shirt-kavya",
    label: "Kavya (shirt & trousers)",
    category: "western",
    prompt: "a 33 year old Indian woman with dusky skin and black hair in a low ponytail, curvy build, wearing a plain light-pink formal shirt with straight beige trousers and nude flats",
  },
];

const SEEDS = [11, 42, 2024];
const outDir = join(process.cwd(), "model-candidates");
mkdirSync(outDir, { recursive: true });

const only = process.argv[2];
const client = new InferenceClient(token);

for (const m of MODELS.filter((x) => !only || x.id === only)) {
  for (const seed of SEEDS) {
    const file = join(outDir, `${m.id}-${seed}.jpg`);
    process.stdout.write(`${m.id} seed ${seed} … `);
    try {
      const blob = await client.textToImage(
        {
          provider: "auto",
          model: "black-forest-labs/FLUX.1-schnell",
          inputs: `${m.prompt}, ${STYLE}`,
          parameters: { width: 768, height: 1152, num_inference_steps: 4, seed },
        },
        { outputType: "blob" }
      );
      writeFileSync(file, Buffer.from(await blob.arrayBuffer()));
      console.log("saved", file);
    } catch (e) {
      console.log("failed:", e instanceof Error ? e.message : e);
    }
  }
}
console.log("\nReview model-candidates/, then copy the best per model to public/models/<id>.jpg.");
