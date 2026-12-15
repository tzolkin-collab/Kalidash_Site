import type { Metadata } from "next";
import articleStyles from "../blog/[slug]/article.module.css";
import HomeHeader from "../home/HomeHeader";
import { fraunces } from "../solucoes/kit-font";
import { MaterialsEntry } from "./MaterialGate";
import styles from "./materiais.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Materiais",
  description: "Os materiais da Kalidash abrem pelo link que você recebeu no post, no vídeo ou no e-mail.",
  robots: { index: false, follow: true },
};

type PageProps = { searchParams: Promise<{ material?: string; codigo?: string }> };

// /materiais: ninguém digita código desde 04/12/2026. Com ?codigo= (links e vídeos antigos), leva ao material dono do
// código; com ?material=, leva à página dele; sem nada, explica que o material abre pelo link recebido.
export default async function MateriaisPage({ searchParams }: PageProps) {
  const { material, codigo } = await searchParams;
  return (
    <div className={`${articleStyles.page} ${fraunces.variable} ${styles.codePage}`}>
      <HomeHeader />
      <main className={styles.codeScreen}>
        <MaterialsEntry code={typeof codigo === "string" ? codigo.slice(0, 60) : ""} wanted={material} />
      </main>
    </div>
  );
}
