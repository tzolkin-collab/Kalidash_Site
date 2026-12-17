"use client";
import { ArticleView } from "../../blog/views";
import type { ArticleViewData } from "../../blog/views";
import { closeDetails } from "../closedDetails";
import { withAuthorSignature } from "@/lib/authorSignature";
import { usePreviewData } from "../usePreviewData";

export default function PreviewArticlePage() {
  const draft = usePreviewData<ArticleViewData>("article");
  if (!draft) return null; // espera o admin mandar o rascunho
  // as perguntas (e todo item que abre e fecha) começam fechadas, e a assinatura do autor sai como no site
  return <ArticleView article={{ ...draft, body: withAuthorSignature(closeDetails(draft.body ?? "")) }} />;
}
