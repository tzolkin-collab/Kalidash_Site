"use client";
import articleStyles from "../../blog/[slug]/article.module.css";
import HomeHeader from "../../home/HomeHeader";
import { fraunces } from "../../solucoes/kit-font";
import { MaterialContent, MaterialHead } from "../../materiais/MaterialView";
import { MaterialGatePreview } from "../../materiais/MaterialGate";
import type { PublicMaterial } from "@/lib/materials";
import type { SiteForm } from "@/lib/siteForms";
import { usePreviewData } from "../usePreviewData";

/* Prévia do editor de materiais (admin > Materiais), com o rascunho que o admin manda (nada salvo). Mesmo desenho da
 * página /materiais/[slug], nos dois estados: o material já aberto e, com needsForm, a tela que pede os dados antes
 * (nome e capa do material à vista, textos de Entrega). O formulário escolhido vem junto no rascunho. */
type MaterialDraft = PublicMaterial & { form?: SiteForm };

export default function PreviewMaterialPage() {
  const draft = usePreviewData<MaterialDraft>("material");
  if (!draft) return null; // espera o admin mandar o rascunho
  return (
    <div className={`${articleStyles.page} ${fraunces.variable}`}>
      <HomeHeader />
      <main className={articleStyles.mainContainer}>
        <article className={articleStyles.articleContent}>
          {draft.needsForm ? (
            <div data-focus="gate">
              <MaterialGatePreview material={draft} form={draft.form} />
            </div>
          ) : (
            <>
              <div data-focus="head">
                <MaterialHead material={draft} />
              </div>
              <div data-focus="body">
                <MaterialContent material={draft} html={draft.body ?? ""} />
              </div>
            </>
          )}
        </article>
      </main>
    </div>
  );
}
