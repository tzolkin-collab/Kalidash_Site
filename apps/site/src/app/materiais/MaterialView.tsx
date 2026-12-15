import articleStyles from "../blog/[slug]/article.module.css";
import ArticleToc from "../blog/ArticleToc";
import { GuideInteractions } from "../blog/ArticleEnhancer";
import styles from "./materiais.module.css";
import { fileSize, type PublicMaterial } from "@/lib/materials";

// Corpo liberado do material: texto do editor (HTML já sanitizado por quem chama), arquivos para baixar e links.
export function MaterialContent({ material, html }: { material: PublicMaterial; html: string }) {
  return (
    <>
      {(material.files.length > 0 || material.links.length > 0) && (
        <section className={styles.downloads} aria-label="Arquivos e links do material">
          {material.files.map((f) => (
            <a key={f.url} className={styles.download} href={f.url} download target="_blank" rel="noopener">
              <span className={styles.fileType}>{(f.type || "arquivo").toUpperCase()}</span>
              <span className={styles.fileName}>{f.name}</span>
              <span className={styles.fileMeta}>{fileSize(f.size)}</span>
              <span className={styles.fileAction} aria-hidden>Baixar ↓</span>
            </a>
          ))}
          {material.links.map((l) => (
            <a key={l.url} className={styles.download} href={l.url} target="_blank" rel="noopener noreferrer">
              <span className={styles.fileType}>LINK</span>
              <span className={styles.fileName}>{l.label || l.url}</span>
              <span className={styles.fileMeta} />
              <span className={styles.fileAction} aria-hidden>Abrir ↗</span>
            </a>
          ))}
        </section>
      )}
      {html && (
        <>
          <div className={articleStyles.body} data-block="article-body" dangerouslySetInnerHTML={{ __html: html }} />
          {/* o mesmo sumário lateral e os mesmos recursos dos guias do blog (pedido da Carol na call de 30/11) */}
          <ArticleToc watch={html} />
          <GuideInteractions watch={html} />
        </>
      )}
    </>
  );
}

// Cabeçalho escuro e capa, no mesmo desenho do artigo do blog. cover={false}: sem a capa grande (antes de abrir, a
// capa aparece pequena dentro do formulário). Capa sem fundo (coverTransparent): aparece inteira, sobre um fundo
// claro, em vez de recortada em 16:9 — uma mockup de e-book não pode sair cortada (call de 04/12).
export function MaterialHead({ material, cover = true }: { material: PublicMaterial; cover?: boolean }) {
  return (
    <>
      {/* data-gated: formulário na tela; o cabeçalho entra na mesma coluna centrada dele (materiais.module.css). */}
      <header className={articleStyles.articleHead} data-tone="dark" data-gated={cover ? undefined : ""}>
        <p className={styles.crumbs}>Material Kalidash</p>
        <h1 className={articleStyles.title}>{material.title}</h1>
        {material.excerpt && <div className={articleStyles.excerpt}>{material.excerpt}</div>}
      </header>
      {cover && material.coverImageUrl && (
        <div className={`${articleStyles.coverContainer} ${material.coverTransparent ? styles.coverPlainBox : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={`${articleStyles.cover} ${material.coverTransparent ? styles.coverPlain : ""}`}
            src={material.coverImageUrl}
            alt=""
            style={material.coverTransparent ? undefined : { objectPosition: `50% ${material.coverImagePos ?? 50}%` }}
          />
        </div>
      )}
    </>
  );
}
