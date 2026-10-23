import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import ExcelJS from "exceljs";
import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { createClient } from "@/lib/supabase/server";
import {
  aiConfigured,
  aiErrorMessage,
  checkDailyLimit,
  COMMON_PARAMS,
  getAnthropic,
  recordUsage,
} from "@/lib/ai/client";
import { MAX_IMPORT_BYTES } from "@/lib/ai/limits";
import { IMPORT_SYSTEM } from "@/lib/ai/prompts";
import { libraryForPrompt, linkToLibrary } from "@/lib/ai/library";
import { ImportOutputSchema } from "@/lib/ai/workoutSchema";
import type { Exercise } from "@/lib/types";

export const maxDuration = 300;

const IMAGE_TYPES: Record<string, "image/jpeg" | "image/png" | "image/webp" | "image/gif"> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

type Block = Anthropic.Beta.BetaContentBlockParam;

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

async function fileToBlocks(name: string, buffer: ArrayBuffer): Promise<Block[] | string> {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const b64 = () => Buffer.from(buffer).toString("base64");

  if (IMAGE_TYPES[ext]) {
    return [{ type: "image", source: { type: "base64", media_type: IMAGE_TYPES[ext], data: b64() } }];
  }
  if (ext === "pdf") {
    return [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64() } }];
  }
  if (ext === "xlsx") {
    const text = await spreadsheetToText(buffer);
    return text ? [{ type: "text", text: `Planilha "${name}":\n\n${text}` }] : "A planilha está vazia.";
  }
  if (ext === "csv" || ext === "txt") {
    const text = new TextDecoder("utf-8").decode(buffer).trim();
    return text ? [{ type: "text", text: `Arquivo "${name}":\n\n${text}` }] : "O arquivo está vazio.";
  }
  if (ext === "heic" || ext === "heif") return "Foto HEIC não suportada. Envie como JPG (no iPhone: Ajustes → Câmera → Formatos → Mais compatível).";
  if (ext === "xls") return "Planilha .xls antiga não suportada. Salve como .xlsx e envie de novo.";
  return "Formato não suportado. Envie JPG, PNG, PDF, XLSX ou CSV.";
}

const BodySchema = z.object({ jobId: z.string().uuid() });

export async function POST(request: NextRequest) {
  if (!aiConfigured()) {
    return NextResponse.json({ error: "IA não configurada (falta ANTHROPIC_API_KEY)." }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Faça login." }, { status: 401 });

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

  const { data: file, error: dlError } = await supabase.storage.from("imports").download(job.file_path);
  if (dlError || !file) return fail("Não foi possível ler o arquivo enviado.", 500);
  if (file.size > MAX_IMPORT_BYTES) return fail("Arquivo acima de 10 MB.");

  let blocks: Block[] | string;
  try {
    blocks = await fileToBlocks(job.file_name, await file.arrayBuffer());
  } catch {
    return fail("Não foi possível abrir o arquivo. Ele pode estar corrompido.");
  }
  if (typeof blocks === "string") return fail(blocks);

  const { data: library } = await supabase
    .from("exercises")
    .select("id, name, muscle_group")
    .eq("personal_id", user.id);
  const lib = (library ?? []) as Pick<Exercise, "id" | "name" | "muscle_group">[];

  try {
    await checkDailyLimit(supabase, user.id);

    const response = await getAnthropic().beta.messages.parse({
      ...COMMON_PARAMS,
      betas: [...COMMON_PARAMS.betas],
      max_tokens: 16000,
      output_config: { effort: "medium", format: betaZodOutputFormat(ImportOutputSchema) },
      system: [
        { type: "text", text: IMPORT_SYSTEM },
        {
          type: "text",
          text: `Biblioteca de exercícios do personal (id | nome | grupo):\n${libraryForPrompt(lib)}`,
          cache_control: { type: "ephemeral" },
        },
      ],
      messages: [
        {
          role: "user",
          content: [...blocks, { type: "text", text: `Transcreva a(s) ficha(s) do arquivo "${job.file_name}".` }],
        },
      ],
    });

    await recordUsage(supabase, user.id, "import_workout", response.usage);

    if (response.stop_reason === "refusal") return fail("A IA não pôde ler este arquivo.");
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return fail("O arquivo é grande demais para ler de uma vez. Divida em arquivos menores.");
    }

    const out = response.parsed_output;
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
