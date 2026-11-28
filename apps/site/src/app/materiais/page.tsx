import type { Metadata } from "next";
import articleStyles from "../blog/[slug]/article.module.css";
import HomeHeader from "../home/HomeHeader";
import SiteFooter from "../home/SiteFooter";
import { fraunces } from "../solucoes/kit-font";
import CodeEntry from "./CodeEntry";
import styles from "./materiais.module.css";

export const metadata: Metadata = {
  title: "Materiais",
  description: "Acesse os materiais da Kalidash com o código que você recebeu.",
  robots: { index: false, follow: true },
};

export default function MateriaisPage() {
  return (
    <div className={`${articleStyles.page} ${fraunces.variable}`}>
      <HomeHeader />
      <main className={articleStyles.mainContainer}>
        <article className={articleStyles.articleContent}>
          <header className={articleStyles.articleHead} data-tone="dark">
            <h1 className={articleStyles.title}>Materiais Kalidash</h1>
            <div className={articleStyles.excerpt}>Guias, planilhas e modelos para aplicar no seu negócio.</div>
          </header>
          <div className={styles.entry}>
            <CodeEntry />
          </div>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
