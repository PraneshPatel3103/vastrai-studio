"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Cloud, Download, HardDrive, Loader2, Trash2, X } from "lucide-react";
import { useProfile } from "@/components/ProfileProvider";
import { deleteLocalHistory, listLocalHistory, type LocalHistoryItem } from "@/lib/historyDB";
import { downloadBlob } from "@/lib/share";
import { istDateTime } from "@/lib/plan";

interface CloudItem {
  id: string;
  mode: string;
  sku_code: string | null;
  price: string | null;
  aspect: string | null;
  created_at: string;
  thumbUrl: string | null;
}

type Viewer = { kind: "cloud"; id: string; url: string; downloadUrl: string } | { kind: "local"; item: LocalHistoryItem; url: string };

export function HistoryGallery() {
  const { isPro, loading: profileLoading } = useProfile();
  const [cloud, setCloud] = useState<CloudItem[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [local, setLocal] = useState<(LocalHistoryItem & { thumbUrl: string })[]>([]);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const loadLocal = useCallback(async () => {
    try {
      const items = await listLocalHistory();
      setLocal((prev) => {
        for (const p of prev) URL.revokeObjectURL(p.thumbUrl);
        return items.map((i) => ({ ...i, thumbUrl: URL.createObjectURL(i.thumb) }));
      });
    } catch {
      toast.error("Could not read history on this device.");
    }
  }, []);

  const loadCloud = useCallback(async () => {
    setCloudLoading(true);
    try {
      const res = await fetch("/api/history", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setCloud(data.items ?? []);
    } catch {
      toast.error("Could not load cloud history (offline?).");
    } finally {
      setCloudLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocal();
  }, [loadLocal]);

  useEffect(() => {
    if (isPro) void loadCloud();
  }, [isPro, loadCloud]);

  const openCloud = async (id: string) => {
    setOpening(id);
    try {
      const res = await fetch(`/api/history/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setViewer({ kind: "cloud", id, url: data.url, downloadUrl: data.downloadUrl });
    } catch {
      toast.error("Could not open this image.");
    } finally {
      setOpening(null);
    }
  };

  const deleteCloud = async (id: string) => {
    if (!confirm("Delete this image from cloud history?")) return;
    const res = await fetch(`/api/history/${id}`, { method: "DELETE" });
    if (res.ok) {
      setCloud((c) => c.filter((x) => x.id !== id));
      setViewer(null);
      toast.success("Deleted");
    } else toast.error("Could not delete.");
  };

  const deleteLocal = async (id: string) => {
    if (!confirm("Delete this image from this device?")) return;
    await deleteLocalHistory(id);
    setViewer(null);
    await loadLocal();
    toast.success("Deleted");
  };

  return (
    <div>
      <h1 className="text-xl font-bold">History</h1>

      {isPro ? (
        <section className="mt-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-gold">
            <Cloud className="h-4 w-4" /> Cloud (Pro)
          </h2>
          {cloudLoading ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          ) : cloud.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-400">No cloud exports yet. Download or share from the studio to save here.</p>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {cloud.map((c) => (
                <button key={c.id} onClick={() => openCloud(c.id)} className="group relative overflow-hidden rounded-xl border border-line bg-card">
                  {c.thumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.thumbUrl} alt={c.sku_code ?? "Export"} className="aspect-[3/4] w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="aspect-[3/4]" />
                  )}
                  {opening === c.id && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </span>
                  )}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[11px]">{c.sku_code || istDateTime(c.created_at)}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
        !profileLoading && (
          <p className="mt-3 rounded-xl border border-line bg-card p-3 text-sm text-zinc-300">
            Your exports are saved on this device.{" "}
            <Link href="/pro" className="text-gold underline">
              Go Pro
            </Link>{" "}
            to keep them in the cloud across phones.
          </p>
        )
      )}

      <section className="mt-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
          <HardDrive className="h-4 w-4" /> On this device
        </h2>
        {local.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-400">
            Nothing yet.{" "}
            <Link href="/studio" className="text-gold underline">
              Create your first catalog
            </Link>
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {local.map((item) => (
              <button
                key={item.id}
                onClick={() => setViewer({ kind: "local", item, url: URL.createObjectURL(item.image) })}
                className="relative overflow-hidden rounded-xl border border-line bg-card"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.thumbUrl} alt={item.sku_code ?? "Export"} className="aspect-[3/4] w-full object-cover" />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 py-0.5 text-[11px]">
                  {item.sku_code || new Date(item.createdAt).toLocaleDateString("en-IN")}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {viewer && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/95 p-3" role="dialog" aria-modal>
          <div className="flex justify-end">
            <button
              className="btn-ghost !min-w-tap !px-2"
              onClick={() => {
                if (viewer.kind === "local") URL.revokeObjectURL(viewer.url);
                setViewer(null);
              }}
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewer.url} alt="Export" className="max-h-full max-w-full rounded-xl object-contain" />
          </div>
          <div className="mx-auto mt-3 grid w-full max-w-md grid-cols-2 gap-2">
            {viewer.kind === "cloud" ? (
              <>
                <a className="btn-gold" href={viewer.downloadUrl}>
                  <Download className="h-4 w-4" /> Download
                </a>
                <button className="btn-ghost text-red-300" onClick={() => deleteCloud(viewer.id)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn-gold"
                  onClick={() =>
                    downloadBlob(
                      viewer.item.image,
                      `vastrai-${viewer.item.sku_code || viewer.item.id.slice(0, 8)}.${viewer.item.image.type === "image/jpeg" ? "jpg" : "webp"}`
                    )
                  }
                >
                  <Download className="h-4 w-4" /> Download
                </button>
                <button className="btn-ghost text-red-300" onClick={() => deleteLocal(viewer.item.id)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
