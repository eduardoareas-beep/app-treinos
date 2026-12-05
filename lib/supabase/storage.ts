import type { SupabaseClient } from "@supabase/supabase-js";

// Arquivos no Storage: os buckets e o caminho de cada tipo de arquivo. O primeiro
// segmento do caminho é o que a política RLS de cada bucket confere
// (supabase/schema.sql; vocabulary.test.ts confere os nomes dos buckets).

export const BUCKETS = {
  progressPhotos: "progress-photos", // {personal}/{aluno}/…  fotos das avaliações
  exerciseMedia: "exercise-media", // {personal}/…           vídeos dos exercícios
  chat: "chat", // {conversa}/…                               imagens do chat
  imports: "imports", // {personal}/…                         arquivos de importação por IA
  checkinPhotos: "checkin-photos", // {aluno}/…               fotos do check-in
} as const;

/** URL assinada que vai gravada no banco e usada direto num <img src>. */
const TEN_YEARS = 60 * 60 * 24 * 365 * 10;

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const extOf = (file: File, fallback: string) => file.name.split(".").pop() || fallback;
const safeName = (name: string) => name.normalize("NFD").replace(/[^\w.-]+/g, "_").slice(-80);

export const storagePath = {
  progressPhoto: (personalId: string, studentId: string, file: File) =>
    `${personalId}/${studentId}/${unique()}.${extOf(file, "jpg")}`,
  exerciseVideo: (personalId: string) => `${personalId}/${unique()}.mp4`,
  chatImage: (threadId: string, file: File) => `${threadId}/${unique()}.${extOf(file, "jpg")}`,
  importFile: (personalId: string, file: File) => `${personalId}/${unique()}-${safeName(file.name)}`,
  checkinPhoto: (studentId: string, file: File) => `${studentId}/${unique()}.${extOf(file, "jpg")}`,
};

type Bucket = (typeof BUCKETS)[keyof typeof BUCKETS];

export async function upload(supabase: SupabaseClient, bucket: Bucket, path: string, file: File, contentType?: string) {
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: contentType ?? (file.type || undefined) });
  if (error) throw error;
  return path;
}

/** Sobe o arquivo e devolve a URL assinada de validade longa. */
export async function uploadAndSign(supabase: SupabaseClient, bucket: Bucket, path: string, file: File, contentType?: string) {
  await upload(supabase, bucket, path, file, contentType);
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, TEN_YEARS);
  if (error) throw error;
  return data.signedUrl;
}

export const uploadProgressPhoto = (supabase: SupabaseClient, personalId: string, studentId: string, file: File) =>
  uploadAndSign(supabase, BUCKETS.progressPhotos, storagePath.progressPhoto(personalId, studentId, file), file);

// Vídeo curto do próprio personal (MP4, até 3 MB; o bucket recusa o que passar).
export const uploadExerciseVideo = (supabase: SupabaseClient, personalId: string, file: File) =>
  uploadAndSign(supabase, BUCKETS.exerciseMedia, storagePath.exerciseVideo(personalId), file, "video/mp4");
