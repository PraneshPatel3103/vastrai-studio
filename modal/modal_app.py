"""
VastrAI Studio: FASHN VTON v1.5 try-on on Modal (scale-to-zero GPU).

Deploy (from the repo root, once):
    pip install modal && modal setup                     # log in to Modal
    modal secret create vastrai-tryon TRYON_SECRET=<long random string>
    modal deploy modal/modal_app.py

The deploy prints the endpoint URL, e.g.
    https://<workspace>--vastrai-tryon-tryon-generate.modal.run
Set it as MODAL_ENDPOINT_URL, and the same random string as MODAL_SECRET, in Cloudflare.

Request:  POST, header "Authorization: Bearer <TRYON_SECRET>", JSON body
          {"person": <base64>, "garment": <base64>, "category": "tops|bottoms|one-pieces",
           "garment_photo_type": "flat-lay|model", "num_timesteps": 30, "seed": 42}
Response: image/webp bytes, or JSON {"error": ...} with a 4xx/5xx status.

Licences: FASHN VTON v1.5 code and weights Apache-2.0; DWPose Apache-2.0;
fashn-human-parser has its own licence (see its README), which the owner accepted.
"""

from __future__ import annotations

import asyncio
import base64
import io
import os
import secrets

import modal

FASHN_COMMIT = "194a30deb69ebf9acc445a13a8695a0d85aa16ea"
WEIGHTS_DIR = "/weights"
MAX_IMAGE_BYTES = 6 * 1024 * 1024
CATEGORIES = {"tops", "bottoms", "one-pieces"}

image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0")
    .pip_install(
        f"fashn-vton @ git+https://github.com/fashn-AI/fashn-vton-1.5@{FASHN_COMMIT}",
        "fastapi[standard]>=0.110",
    )
    .env({"HF_HOME": f"{WEIGHTS_DIR}/hf", "HF_HUB_DISABLE_TELEMETRY": "1"})
    # Bake all weights (~2.3 GB) into the image so cold starts never download anything.
    .run_commands(
        f"git clone https://github.com/fashn-AI/fashn-vton-1.5 /opt/fashn && cd /opt/fashn && git checkout {FASHN_COMMIT}",
        f"python /opt/fashn/scripts/download_weights.py --weights-dir {WEIGHTS_DIR}",
    )
)

with image.imports():
    from fastapi import Request
    from fastapi.responses import JSONResponse, Response
    from PIL import Image

app = modal.App("vastrai-tryon", image=image)


def _decode(b64: str) -> "Image.Image":
    raw = base64.b64decode(b64)
    if len(raw) > MAX_IMAGE_BYTES:
        raise ValueError("image too large")
    return Image.open(io.BytesIO(raw)).convert("RGB")


@app.cls(
    gpu="L4",  # 24 GB, bf16-capable: the cheapest Modal GPU that runs the model natively in bf16
    scaledown_window=120,  # scale to zero 2 minutes after the last request
    max_containers=1,  # at most one GPU at a time, protects the free monthly credits
    timeout=180,
    secrets=[modal.Secret.from_name("vastrai-tryon")],
)
class TryOn:
    @modal.enter()
    def load(self) -> None:
        from fashn_vton import TryOnPipeline

        self.pipeline = TryOnPipeline(weights_dir=WEIGHTS_DIR)
        self.secret = os.environ["TRYON_SECRET"]

    def _run(self, person, garment, category, photo_type, steps, seed) -> bytes:
        result = self.pipeline(
            person_image=person,
            garment_image=garment,
            category=category,
            garment_photo_type=photo_type,
            num_timesteps=steps,
            seed=seed,
        )
        buf = io.BytesIO()
        result.images[0].save(buf, format="WEBP", quality=90)
        return buf.getvalue()

    @modal.fastapi_endpoint(method="POST", docs=False)
    async def generate(self, request: Request):
        auth = request.headers.get("authorization", "")
        token = auth[7:] if auth.lower().startswith("bearer ") else ""
        if not token or not secrets.compare_digest(token, self.secret):
            return JSONResponse({"error": "unauthorized"}, status_code=401)

        try:
            body = await request.json()
            person = _decode(body["person"])
            garment = _decode(body["garment"])
        except Exception:
            return JSONResponse({"error": "invalid images"}, status_code=400)

        category = body.get("category")
        if category not in CATEGORIES:
            return JSONResponse({"error": "invalid category"}, status_code=400)
        photo_type = body.get("garment_photo_type", "flat-lay")
        if photo_type not in ("model", "flat-lay"):
            photo_type = "flat-lay"
        steps = int(min(max(int(body.get("num_timesteps", 30)), 10), 50))
        seed = int(body.get("seed", 42))

        try:
            webp = await asyncio.to_thread(self._run, person, garment, category, photo_type, steps, seed)
        except Exception as e:  # surface a short reason; details stay in Modal logs
            print("try-on failed:", repr(e))
            return JSONResponse({"error": "inference failed"}, status_code=500)
        return Response(content=webp, media_type="image/webp")
