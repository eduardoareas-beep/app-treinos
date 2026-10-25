import type { SupabaseClient } from "@supabase/supabase-js";

const BUCKET = "progress-photos";
const TEN_YEARS = 60 * 60 * 24 * 365 * 10;

// Sobe uma foto de progresso pro Storage (bucket privado) e devolve uma URL
// assinada de validade longa — pronta pra usar direto num <img src>.
// Caminho: {personal_id}/{student_id}/{timestamp}-{nome}, exigido pela
// política de RLS do bucket (primeiro segmento = auth.uid()).
export async function uploadProgressPhoto(
  supabase: SupabaseClient,
  personalId: string,
  studentId: string,
  file: File,
): Promise<string> {
  const ext = file.name.split(".").pop() || "jpg";
  const path = `${personalId}/${studentId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type || undefined });
  if (uploadError) throw uploadError;

  const { data, error: signError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, TEN_YEARS);
  if (signError) throw signError;

  return data.signedUrl;
}

// Vídeo curto do próprio personal para um exercício (MP4, até 3 MB / 10 s; os limites
// são checados na tela e o bucket recusa o que passar). Caminho: {personal_id}/{arquivo}.
// Devolve a URL assinada de validade longa, que vai em exercises.media_url.
export async function uploadExerciseVideo(
  supabase: SupabaseClient,
  personalId: string,
  file: File,
): Promise<string> {
  const path = `${personalId}/${Date.now()}-${Math.random().toString(36).slice(2)}.mp4`;
  const { error: uploadError } = await supabase.storage
    .from("exercise-media")
    .upload(path, file, { contentType: "video/mp4" });
  if (uploadError) throw uploadError;

  const { data, error: signError } = await supabase.storage
    .from("exercise-media")
    .createSignedUrl(path, TEN_YEARS);
  if (signError) throw signError;
  return data.signedUrl;
}
