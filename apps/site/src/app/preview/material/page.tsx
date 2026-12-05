"use client";
import articleStyles from "../../blog/[slug]/article.module.css";
import HomeHeader from "../../home/HomeHeader";
import { fraunces } from "../../solucoes/kit-font";
import { MaterialContent, MaterialHead } from "../../materiais/MaterialView";
import type { PublicMaterial } from "@/lib/materials";
import { usePreviewData } from "../usePreviewData";

/* Prévia do editor de materiais (admin > Materiais): o material já aberto, como fica depois do formulário, com o
 * rascunho que o admin manda (nada salvo). Mesmo desenho da página /materiais/[slug]. */
export default function PreviewMaterialPage() {
  const draft = usePreviewData<PublicMaterial>("material");
  if (!draft) return null; // espera o admin mandar o rascunho
  return (
    <div className={`${articleStyles.page} ${fraunces.variable}`}>
      <HomeHeader />
      <main className={articleStyles.mainContainer}>
        <article className={articleStyles.articleContent}>
          <div data-focus="head">
            <MaterialHead material={draft} />
          </div>
          <div data-focus="body">
            <MaterialContent material={draft} html={draft.body ?? ""} />
          </div>
        </article>
      </main>
    </div>
  );
}
