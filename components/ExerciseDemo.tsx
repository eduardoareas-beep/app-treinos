"use client";

import { useEffect, useMemo, useState } from "react";
import { isDirectVideo } from "@/lib/exerciseCatalog";

/**
 * ExerciseDemo — botão de texto que abre um modal com foto(s)/vídeo de
 * demonstração do exercício.
 *
 * Interface estável (consumida também por app/painel/alunos/[id]/ficha/[workoutId]
 * via components/FichaBuilder, construído por outro agente em paralelo):
 *
 *   name: string;
 *   image?: string | null;
 *   image2?: string | null;
 *   video?: string | null;
 *   label?: string;        // texto do botão, default "ver demonstração"
 *   className?: string;    // classes do botão-texto
 *
 * `video` pode ser YouTube (embed) ou um MP4 (vídeo enviado pelo personal).
 * O MP4 só é baixado depois de um toque em "Tocar vídeo" (nada de preload):
 * no celular, fora do wifi, o modal mostra a foto e não gasta dados sozinho.
 *
 * Retorna null se não há image nem video (nada para demonstrar).
 */
export default function ExerciseDemo({
  name,
  image,
  image2,
  video,
  label = "ver demonstração",
  className = "text-xs font-medium text-brand-300 hover:underline",
}: {
  name: string;
  image?: string | null;
  image2?: string | null;
  video?: string | null;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"photos" | "video">(image ? "photos" : "video");
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);

  const direct = !!video && isDirectVideo(video);
  const embedUrl = useMemo(() => (video && !direct ? toYoutubeEmbed(video) : null), [video, direct]);

  // Alterna entre image e image2 a cada ~850ms enquanto o modal está aberto
  // e estamos no modo fotos, criando um efeito de "movimento animado".
  useEffect(() => {
    if (!open || mode !== "photos" || !image || !image2) return;
    setFrame(0);
    const id = setInterval(() => {
      setFrame((f) => (f === 0 ? 1 : 0));
    }, 850);
    return () => clearInterval(id);
  }, [open, mode, image, image2]);

  if (!image && !video) return null;

  const currentImage = frame === 1 && image2 ? image2 : image;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPlaying(false);
          setOpen(true);
        }}
        className={className}
      >
        {label}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="card w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-ink-700 px-4 py-3">
              <h3 className="text-sm font-semibold text-zinc-100">{name}</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-zinc-400 hover:text-zinc-200"
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>

            <div className="bg-ink-950 p-4">
              {mode === "photos" && currentImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  loading="lazy"
                  decoding="async"
                  src={currentImage}
                  alt={name}
                  className="mx-auto max-h-80 w-full rounded-lg object-contain"
                />
              )}

              {mode === "video" && video && (
                <>
                  {direct ? (
                    playing ? (
                      <video
                        src={video}
                        poster={image ?? undefined}
                        controls
                        autoPlay
                        playsInline
                        preload="none"
                        className="mx-auto max-h-80 w-full rounded-lg bg-black object-contain"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPlaying(true)}
                        className="relative mx-auto grid min-h-40 w-full place-items-center overflow-hidden rounded-lg border border-ink-700 bg-ink-900"
                      >
                        {image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={image} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-contain opacity-60" />
                        )}
                        <span className="btn-primary relative">▶ Tocar vídeo</span>
                      </button>
                    )
                  ) : embedUrl ? (
                    <div className="aspect-video w-full overflow-hidden rounded-lg">
                      <iframe
                        src={embedUrl}
                        title={name}
                        className="h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <div className="grid place-items-center gap-3 rounded-lg border border-ink-700 bg-ink-900 py-10 text-center">
                      <p className="text-sm text-zinc-400">
                        Não foi possível incorporar este vídeo.
                      </p>
                      <a
                        href={video}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-ghost"
                      >
                        Abrir no YouTube
                      </a>
                    </div>
                  )}
                </>
              )}
            </div>

            {image && video && (
              <div className="border-t border-ink-700 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setMode(mode === "photos" ? "video" : "photos")}
                  className="btn-ghost w-full"
                >
                  {mode === "photos" ? "assistir em vídeo" : "ver fotos"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// Converte uma URL de vídeo em um embed do YouTube quando possível.
// Aceita: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/shorts/ID.
// Qualquer outro formato (ex: URL de busca) retorna null — quem chama
// deve oferecer apenas um link "Abrir no YouTube".
function toYoutubeEmbed(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      const id = u.pathname.slice(1).split("/")[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }

    if (host === "youtube.com" || host === "m.youtube.com") {
      if (u.pathname === "/watch") {
        const id = u.searchParams.get("v");
        return id ? `https://www.youtube.com/embed/${id}` : null;
      }
      if (u.pathname.startsWith("/shorts/")) {
        const id = u.pathname.split("/")[2];
        return id ? `https://www.youtube.com/embed/${id}` : null;
      }
      if (u.pathname.startsWith("/embed/")) {
        return url;
      }
    }

    return null;
  } catch {
    return null;
  }
}
