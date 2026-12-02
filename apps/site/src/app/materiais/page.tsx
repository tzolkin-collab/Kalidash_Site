import type { Metadata } from "next";
import articleStyles from "../blog/[slug]/article.module.css";
import HomeHeader from "../home/HomeHeader";
import { fraunces } from "../solucoes/kit-font";
import { CodeScreen } from "./MaterialGate";
import { fetchMaterialSettings } from "@/lib/materials";
import { fetchSiteForm } from "@/lib/siteForms";
import styles from "./materiais.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Materiais",
  description: "Acesse os materiais da Kalidash com o código que você recebeu.",
  robots: { index: false, follow: true },
};

type PageProps = { searchParams: Promise<{ material?: string }> };

// Tela de código: uma tela só para todos os materiais, separada da página do material.
export default async function MateriaisPage({ searchParams }: PageProps) {
  const [{ material }, settings, form] = await Promise.all([searchParams, fetchMaterialSettings(), fetchSiteForm("material-codigo")]);
  return (
    <div className={`${articleStyles.page} ${fraunces.variable} ${styles.codePage}`}>
      <HomeHeader />
      <main className={styles.codeScreen}>
        <CodeScreen settings={settings} wanted={material} form={form} />
      </main>
    </div>
  );
}
