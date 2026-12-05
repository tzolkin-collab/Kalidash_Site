import type { Metadata } from "next";
import Link from "next/link";
import articleStyles from "./blog/[slug]/article.module.css";
import HomeHeader from "./home/HomeHeader";
import { fraunces } from "./solucoes/kit-font";
import styles from "./materiais/materiais.module.css";

export const metadata: Metadata = { title: "Página não encontrada", robots: { index: false, follow: false } };

// 404 do site inteiro (artigo, material ou endereço que não existe), no mesmo desenho da tela de código dos materiais.
export default function NotFound() {
  return (
    <div className={`${articleStyles.page} ${fraunces.variable} ${styles.codePage}`}>
      <HomeHeader />
      <main className={styles.codeScreen}>
        <div className={styles.codeCard}>
          <p className={styles.codeEyebrow}>Erro 404</p>
          <h1 className={styles.codeTitle}>Esta página não existe</h1>
          <p className={styles.codeText}>O endereço pode ter mudado ou o conteúdo saiu do ar. Volte para o início ou veja os artigos do blog.</p>
          <div className={styles.notFoundActions}>
            <Link className={styles.notFoundPrimary} href="/">Ir para o início</Link>
            <Link className={styles.notFoundLink} href="/blog">Ver o blog</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
