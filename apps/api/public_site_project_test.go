package main

import "testing"

// O site como projeto conectado (public_site_project.go), nas partes que não precisam de banco.

func TestSiteProjectOriginsJuntaSiteUrlEAllowedOrigins(t *testing.T) {
	t.Setenv("SITE_URL", "https://www.kalidash.com")
	t.Setenv("ALLOWED_ORIGINS", "https://admin.kalidash.com, https://www.kalidash.com , nao-e-url, http://localhost:5173")

	got := siteProjectOrigins()
	want := []string{"https://www.kalidash.com", "https://admin.kalidash.com", "http://localhost:5173"}
	if len(got) != len(want) {
		t.Fatalf("origens: quero %v, veio %v", want, got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("origem %d: quero %q, veio %q", i, want[i], got[i])
		}
	}
}

func TestSiteProjectOriginsSemEnvNaoInventa(t *testing.T) {
	t.Setenv("SITE_URL", "")
	t.Setenv("ALLOWED_ORIGINS", "")
	if got := siteProjectOrigins(); len(got) != 0 {
		t.Errorf("sem env não há origem a declarar, veio %v", got)
	}
}

func TestSiteLeadProjectSoMandaIdQuandoOProjetoExiste(t *testing.T) {
	antes := siteProjectReady
	t.Cleanup(func() { siteProjectReady = antes })

	// Sem o projeto no banco, a captura pública tem de gravar como antes de 10/12/2026: projeto sintético, sem id
	// (IngestLead recusaria um id sem funil, e a dedup do D29 continua não valendo para o site).
	siteProjectReady = false
	p := siteLeadProject("q4", "q4:novos", "Site — site-pagina-diagnostico")
	if p.ID != "" {
		t.Errorf("sem projeto garantido, o lead não pode apontar para um projeto: %q", p.ID)
	}
	if string(p.PipelineID) != "q4" || string(p.StageID) != "q4:novos" {
		t.Errorf("o destino tem de vir de publicLeadTarget: %q / %q", p.PipelineID, p.StageID)
	}
	if p.SourceName != "Site — site-pagina-diagnostico" {
		t.Errorf("a fonte do lead continua granular, veio %q", p.SourceName)
	}

	siteProjectReady = true
	if p := siteLeadProject("q4", "q4:novos", "Site — site-material-x"); p.ID != siteProjectID {
		t.Errorf("com o projeto no ar, o envio tem de ligar nele (fonte na tela + dedup): %q", p.ID)
	}
}
