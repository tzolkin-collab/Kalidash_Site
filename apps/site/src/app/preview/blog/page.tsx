"use client";
import { BlogGalleryView } from "../../blog/views";
import type { GalleryCategory, GalleryItem } from "../../blog/views";
import { closeDetails } from "../closedDetails";
import { usePreviewData } from "../usePreviewData";

type GalleryDraft = {
  heroHtml: string | null;
  items: GalleryItem[];
  categoriesCatalog?: GalleryCategory[];
  activeCategorySlug?: string | null;
};

export default function PreviewBlogPage() {
  const draft = usePreviewData<GalleryDraft>("gallery");
  if (!draft) return null; // espera o admin mandar o rascunho
  return (
    <BlogGalleryView
      heroHtml={draft.heroHtml ? closeDetails(draft.heroHtml) : null}
      items={draft.items}
      categoriesCatalog={draft.categoriesCatalog}
      initialCategorySlug={draft.activeCategorySlug ?? null}
    />
  );
}
