import Link from "next/link";
import HomeHeader from "../home/HomeHeader";
import SiteFooter from "../home/SiteFooter";
import { fraunces } from "../solucoes/kit-font";
import { coverFit, materialCardMeta, type PublicMaterialCard } from "@/lib/materials";
import { OpenWithCode } from "./MaterialGate";
import styles from "./materiais.module.css";

function LockIcon() {
  return (
    <svg
      className={styles.galleryLockIcon}
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect x="3" y="7" width="10" height="7.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function cardLayoutRole(index: number, total: number): "single" | "duo" | "default" {
  if (total === 1) return "single";
  if (total === 2) return "duo";
  const remainder = total % 3;
  if (remainder === 2 && index >= total - 2) return "duo";
  if (remainder === 1 && total >= 4 && index >= total - 4) return "duo";
  return "default";
}

export function MaterialsGallery({
  cards,
  isDevDemo = false,
}: {
  cards: PublicMaterialCard[];
  isDevDemo?: boolean;
}) {
  const total = cards.length;

  return (
    <div className={`${styles.galleryPage} ${fraunces.variable}`}>
      <HomeHeader />

      <main className={styles.galleryMain}>
        {isDevDemo && (
          <div className={styles.devDemoBanner} role="status">
            Prévia local (API local desligada) — exibindo cards de demonstração para navegação. Em produção entram apenas os materiais publicados no admin.
          </div>
        )}

        <section className={styles.galleryHero} data-block="materials-hero" data-tone="dark">
          <div className={styles.galleryHeroLead}>
            <p className={styles.galleryEyebrow}>Materiais &amp; Guias · Kalidash</p>
            <h1 className={styles.galleryTitle}>
              Materiais práticos para a <span>próxima operação.</span>
            </h1>
          </div>
          <p className={styles.galleryIntro}>
            Guias, diagnósticos, planilhas e modelos aplicados nas nossas frentes de cultura, governança e agentes de IA. Escolha um material e preencha seus dados para liberar o acesso imediato.
          </p>
          {/* Materiais por código não aparecem aqui: abrem com o código, digitado neste campo ou no link recebido. */}
          <div className={styles.galleryCodeWrap}>
            <OpenWithCode tone="gallery" />
          </div>
        </section>

        {total > 0 ? (
          <section
            className={styles.galleryGrid}
            data-block="materials-gallery"
            data-count={total}
            aria-label="Materiais disponíveis"
          >
            {cards.map((card, index) => {
              const gated = card.requireForm !== false;
              const fit = coverFit(card);
              const href = `/materiais/${encodeURIComponent(card.slug)}`;
              const layout = cardLayoutRole(index, total);

              return (
                <article
                  key={card.slug}
                  className={styles.galleryCard}
                  data-block="material-card"
                  data-layout={layout}
                  data-gated={gated ? "true" : "false"}
                >
                  {card.coverImageUrl ? (
                    <div
                      className={`${styles.galleryCoverWrap} ${
                        fit === "contain" ? styles.galleryCoverPlainWrap : ""
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        className={styles.galleryCover}
                        data-fit={fit}
                        src={card.coverImageUrl}
                        alt=""
                        width={960}
                        height={540}
                        loading={index < 3 ? "eager" : "lazy"}
                        decoding="async"
                        style={
                          fit === "contain"
                            ? undefined
                            : { objectPosition: `50% ${card.coverImagePos ?? 50}%` }
                        }
                      />
                    </div>
                  ) : (
                    <div className={styles.galleryCoverFallback} aria-hidden="true">
                      <span className={styles.galleryFallbackTag}>Material Kalidash</span>
                      <span className={styles.galleryFallbackRule} />
                    </div>
                  )}

                  <p className={styles.galleryMeta}>
                    {gated && <LockIcon />}
                    <span>{materialCardMeta(card)}</span>
                  </p>

                  <h2 className={styles.galleryCardTitle}>
                    <Link className={styles.galleryCardLink} href={href}>
                      {card.title}
                    </Link>
                  </h2>

                  {card.excerpt && <p className={styles.galleryCardExcerpt}>{card.excerpt}</p>}

                  <span className={styles.galleryCardCta} aria-hidden="true">
                    {gated ? "Preencher e liberar" : "Abrir material"}{" "}
                    <span className={styles.galleryCardArrow}>→</span>
                  </span>
                </article>
              );
            })}
          </section>
        ) : (
          <section className={styles.galleryEmpty} aria-live="polite">
            <p className={styles.galleryEmptyEyebrow}>Biblioteca em atualização</p>
            <h2 className={styles.galleryEmptyTitle}>Os materiais abrem pelo link enviado pela Kalidash</h2>
            <p className={styles.galleryEmptyText}>
              Nenhum material está listado nesta vitrine no momento. Se você recebeu um link direto em uma aula, post ou e-mail, abra esse endereço para preencher seus dados e acessar o conteúdo.
            </p>
            <div className={styles.galleryEmptyActions}>
              <Link className={styles.galleryEmptyPrimary} href="/blog">
                Ler artigos do blog
              </Link>
              <Link className={styles.galleryEmptySecondary} href="/">
                Voltar ao início
              </Link>
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
