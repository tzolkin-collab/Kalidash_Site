import type { Metadata } from "next";
import articleStyles from "../blog/[slug]/article.module.css";
import HomeHeader from "../home/HomeHeader";
import { fraunces } from "../solucoes/kit-font";
import { fetchPublicMaterials, getDevDemoCards } from "@/lib/materials";
import { MaterialsEntry } from "./MaterialGate";
import { MaterialsGallery } from "./MaterialsGallery";
import styles from "./materiais.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Materiais",
  description: "Guias, planilhas e materiais práticos da Kalidash, liberados mediante preenchimento de cadastro.",
  // A galeria não tem link direto no site (acesso só por link enviado pela Kalidash — call de 16/12/2026) e não entra no Google.
  robots: { index: false, follow: false },
};

type PageProps = { searchParams: Promise<{ material?: string; codigo?: string; demo?: string }> };

// /materiais:
// - Com ?codigo= (campo "Abrir com código" da galeria e links antigos) ou ?material=, leva à página do material dono.
// - Sem parâmetros, exibe a galeria com os materiais livres publicados e o campo "Abrir com código" (os por código ficam
//   fora da galeria e abrem só com o código). Todos pedem os dados antes de abrir.
export default async function MateriaisPage({ searchParams }: PageProps) {
  const { material, codigo, demo } = await searchParams;
  const cleanCode = typeof codigo === "string" ? codigo.trim().slice(0, 60) : "";
  const cleanMaterial = typeof material === "string" ? material.trim() : "";

  if (cleanCode || cleanMaterial) {
    return (
      <div className={`${articleStyles.page} ${fraunces.variable} ${styles.codePage}`}>
        <HomeHeader />
        <main className={styles.codeScreen}>
          <MaterialsEntry key={`${cleanCode}:${cleanMaterial}`} code={cleanCode} wanted={cleanMaterial || undefined} />
        </main>
      </div>
    );
  }

  const cards = await fetchPublicMaterials();
  const useDevDemo = process.env.NODE_ENV === "development" && demo === "1" && cards.length === 0;

  return <MaterialsGallery cards={useDevDemo ? getDevDemoCards() : cards} isDevDemo={useDevDemo} />;
}
