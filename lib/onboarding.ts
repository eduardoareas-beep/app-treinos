// Checklist de onboarding do personal, derivado dos dados (sem tabela própria).

export type OnboardingFacts = {
  students: number;
  workouts: number;
  /** Algum aluno já recebeu link de convite ou já está vinculado. */
  invited: boolean;
  finishedSessions: number;
  pushSubscribed: boolean;
  dismissedAt: string | null;
  /** Aluno para onde os passos de ficha e convite levam. */
  firstStudentId: string | null;
};

export type OnboardingStep = {
  key: "aluno" | "ficha" | "convite" | "treino" | "notificacoes";
  title: string;
  hint: string;
  cta: string;
  href: string;
  done: boolean;
};

export type Checklist = {
  steps: OnboardingStep[];
  doneCount: number;
  complete: boolean;
  /** Dispensado ou completo: não mostrar. */
  hidden: boolean;
};

export function computeChecklist(f: OnboardingFacts): Checklist {
  const studentPage = f.firstStudentId ? `/painel/alunos/${f.firstStudentId}` : "/painel/alunos?novo=1";
  const steps: OnboardingStep[] = [
    {
      key: "aluno",
      title: "Cadastre um aluno",
      hint: "Um por um ou importando a planilha.",
      cta: "Cadastrar",
      href: "/painel/alunos?novo=1",
      done: f.students > 0,
    },
    {
      key: "ficha",
      title: "Monte uma ficha",
      hint: "Do zero, a partir de um modelo ou gerada com IA.",
      cta: "Montar ficha",
      href: studentPage,
      done: f.workouts > 0,
    },
    {
      key: "convite",
      title: "Convide o aluno",
      hint: "Link pelo WhatsApp ou QR code.",
      cta: "Convidar",
      href: studentPage,
      done: f.invited,
    },
    {
      key: "treino",
      title: "Veja o primeiro treino concluído",
      hint: "Aparece aqui quando o aluno marcar um treino como feito.",
      cta: "Ver alunos",
      href: "/painel/alunos",
      done: f.finishedSessions > 0,
    },
    {
      key: "notificacoes",
      title: "Ative as notificações",
      hint: "Receba aviso de mensagens e treinos concluídos.",
      cta: "Ativar",
      href: "/painel/configuracoes",
      done: f.pushSubscribed,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const complete = doneCount === steps.length;
  return { steps, doneCount, complete, hidden: complete || !!f.dismissedAt };
}
