"use client";
import { ArticleView } from "../../blog/views";
import type { ArticleViewData } from "../../blog/views";
import { closeDetails } from "../closedDetails";
import { usePreviewData } from "../usePreviewData";

export default function PreviewArticlePage() {
  const draft = usePreviewData<ArticleViewData>("article");
  if (!draft) return null; // espera o admin mandar o rascunho
  // as perguntas (e todo item que abre e fecha) começam fechadas, como no site
  return <ArticleView article={{ ...draft, body: closeDetails(draft.body ?? "") }} />;
}
