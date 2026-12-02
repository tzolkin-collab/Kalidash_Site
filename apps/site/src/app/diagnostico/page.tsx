import type { Metadata } from "next";
import DiagnosticoClient from "./DiagnosticoClient";
import { fetchSiteForm } from "@/lib/siteForms";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Sessão de Diagnóstico Estratégico",
  description:
    "Descubra o potencial de eficiência da sua operação. Agende uma sessão individual com os especialistas da Kalidash para mapear gargalos e estruturar agentes de IA.",
  openGraph: {
    title: "Diagnóstico Estratégico | Kalidash",
    description:
      "Descubra o potencial de eficiência da sua operação com especialistas em agentes de IA.",
  },
};

// Perguntas e textos do formulário: admin > Formulários > Diagnóstico (sem a API, o padrão de lib/siteForms.ts).
export default async function DiagnosticoPage() {
  const form = await fetchSiteForm("diagnostico");
  return <DiagnosticoClient form={form} />;
}
