import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import ExcelJS from "exceljs";
import { extractText, getDocumentProxy } from "unpdf";
import { requireApiUser } from "@/lib/apiAuth";
import {
  aiConfigured,
  aiErrorMessage,
  addUsage,
  generateStructured,
  transcribeImage,
  type AiUsage,
} from "@/lib/ai/client";
import { MAX_IMPORT_BYTES } from "@/lib/ai/limits";
import { IMPORT_SYSTEM } from "@/lib/ai/prompts";
import { libraryForPrompt, linkToLibrary } from "@/lib/ai/library";
import { ImportOutputSchema } from "@/lib/ai/workoutSchema";
import type { Exercise } from "@/lib/types";
import { BUCKETS } from "@/lib/supabase/storage";
import { checkPersonalLimit, recordUsage } from "@/lib/ai/usage";

export const maxDuration = 300;

const IMAGE_EXTS = ["jpg", "jpeg", "png", "webp"];

// O que vai para a IA: texto pronto (planilha, CSV, PDF com texto) ou uma foto
// que o modelo de visão transcreve antes.
type Source = { kind: "text"; text: string } | { kind: "image" };

const VISION_PROMPT = `Transcreva fielmente todo o conteúdo desta imagem de ficha de treino, sem resumir nem corrigir.
Mantenha a estrutura: títulos (Treino A, B…), nomes dos exercícios, séries x repetições, cargas, descanso e observações, uma linha por exercício.
Marque com [?] o que estiver ilegível. Se a imagem não tiver uma ficha de treino, descreva em uma frase o que ela mostra.`;

// Planilhas: o modelo não lê Excel, então cada aba vira uma tabela de texto.
async function spreadsheetToText(buffer: ArrayBuffer): Promise<string> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const parts: string[] = [];
  wb.eachSheet((sheet) => {
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell) => cells.push((cell.text ?? "").replace(/\s+/g, " ").trim()));
      if (cells.some(Boolean)) rows.push(cells.join(" | "));
    });
    if (rows.length) parts.push(`### Aba "${sheet.name}"\n${rows.join("\n")}`);
  });
  return parts.join("\n\n");
}

async function pdfToText(buffer: ArrayBuffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: false });
  return text
    .map((page, i) => `### Página ${i + 1}\n${page.trim()}`)
    .filter((page) => page.split("\n")[1])
    .join("\n\n");
}

async function fileToSource(name: string, buffer: ArrayBuffer): Promise<Source | string> {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";

  if (IMAGE_EXTS.includes(ext)) return { kind: "image" };
  if (ext === "pdf") {
    const text = await pdfToText(buffer);
    // PDF escaneado não tem texto extraível
    if (text.replace(/### Página \d+/g, "").trim().length < 20) {
      return "Este PDF é uma imagem escaneada. Envie as páginas como foto (JPG ou PNG).";
    }
    return { kind: "text", text: `PDF "${name}":\n\n${text}` };
  }
  if (ext === "xlsx") {
    const text = await spreadsheetToText(buffer);
    return text ? { kind: "text", text: `Planilha "${name}":\n\n${text}` } : "A planilha está vazia.";
  }
  if (ext === "csv" || ext === "txt") {
    const text = new TextDecoder("utf-8").decode(buffer).trim();
    return text ? { kind: "text", text: `Arquivo "${name}":\n\n${text}` } : "O arquivo está vazio.";
  }
  if (ext === "heic" || ext === "heif") return "Foto HEIC não suportada. Envie como JPG (no iPhone: Ajustes → Câmera → Formatos → Mais compatível).";
  if (ext === "xls") return "Planilha .xls antiga não suportada. Salve como .xlsx e envie de novo.";
  return "Formato não suportado. Envie JPG, PNG, WEBP, PDF, XLSX ou CSV.";
}

const BodySchema = z.object({ jobId: z.string().uuid() });

export async function POST(request: NextRequest) {
  if (!aiConfigured()) {
    return NextResponse.json({ error: "IA não configurada (falta GROQ_API_KEY)." }, { status: 503 });
  }

  const auth = await requireApiUser("personal");
  if ("error" in auth) return auth.error;
  const { supabase, user } = auth;

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });

  const { data: job } = await supabase
    .from("import_jobs")
    .select("*")
    .eq("id", parsed.data.jobId)
    .eq("personal_id", user.id)
    .maybeSingle();
  if (!job) return NextResponse.json({ error: "Importação não encontrada." }, { status: 404 });

  const fail = async (message: string, status = 422) => {
    await supabase.from("import_jobs").update({ status: "error", error: message }).eq("id", job.id);
    return NextResponse.json({ error: message }, { status });
  };

  await supabase.from("import_jobs").update({ status: "processing", error: null }).eq("id", job.id);

  const { data: file, error: dlError } = await supabase.storage.from(BUCKETS.imports).download(job.file_path);
  if (dlError || !file) return fail("Não foi possível ler o arquivo enviado.", 500);
  if (file.size > MAX_IMPORT_BYTES) return fail("Arquivo acima de 10 MB.");

  let source: Source | string;
  try {
    source = await fileToSource(job.file_name, await file.arrayBuffer());
  } catch {
    return fail("Não foi possível abrir o arquivo. Ele pode estar corrompido.");
  }
  if (typeof source === "string") return fail(source);

  const { data: library } = await supabase
    .from("exercises")
    .select("id, name, muscle_group")
    .eq("personal_id", user.id);
  const lib = (library ?? []) as Pick<Exercise, "id" | "name" | "muscle_group">[];

  try {
    await checkPersonalLimit(supabase, user.id);

    let usage: AiUsage = { input_tokens: 0, output_tokens: 0 };
    let content: string;
    if (source.kind === "image") {
      // Link temporário: a foto vai direto do Storage para a IA, sem base64
      const { data: signed } = await supabase.storage.from(BUCKETS.imports).createSignedUrl(job.file_path, 600);
      if (!signed) return fail("Não foi possível ler o arquivo enviado.", 500);
      const transcript = await transcribeImage(signed.signedUrl, VISION_PROMPT);
      usage = transcript.usage;
      if (!transcript.text) {
        await recordUsage(supabase, { personalId: user.id, feature: "import_workout", usage });
        return fail("A IA não conseguiu ler esta foto. Tente uma foto mais nítida.");
      }
      content = `Transcrição da foto "${job.file_name}":\n\n${transcript.text}`;
    } else {
      content = source.text;
    }

    const result = await generateStructured(
      ImportOutputSchema,
      "fichas_importadas",
      `${IMPORT_SYSTEM}\n\nBiblioteca de exercícios do personal (id | nome | grupo):\n${libraryForPrompt(lib)}`,
      `${content}\n\nTranscreva a(s) ficha(s) do arquivo "${job.file_name}".`,
    );
    await recordUsage(supabase, { personalId: user.id, feature: "import_workout", usage: addUsage(usage, result.usage) });

    const out = result.data;
    if (!out.found || out.workouts.length === 0) {
      return fail(out.message || "Não encontramos uma ficha de treino neste arquivo.");
    }

    const workouts = out.workouts.map((w) => linkToLibrary(w, lib));
    await supabase.from("import_jobs").update({ status: "ready", result: workouts }).eq("id", job.id);
    return NextResponse.json({ workouts });
  } catch (error) {
    console.error("import-workout", error);
    return fail(aiErrorMessage(error), 502);
  }
}
