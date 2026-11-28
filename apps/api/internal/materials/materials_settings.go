package materials

import (
	"encoding/json"
	"kalidash-logs/internal/platform/httpx"
	"kalidash-logs/internal/platform/settings"
	"kalidash-logs/internal/platform/text"
	"log"
	"net/http"
	"strings"
)

// Tela de código dos Materiais (/materiais no site): uma tela só para todos os materiais, separada da página do
// material. Os textos ficam aqui, configurados uma vez no admin; o material guarda só os seus códigos.

type MaterialSettings struct {
	GateTitle   string `json:"gateTitle"`
	GateText    string `json:"gateText"`
	ButtonLabel string `json:"buttonLabel"`
}

var defaultMaterialSettings = MaterialSettings{
	GateTitle:   "Digite o código do seu material",
	GateText:    "Coloque o código que apareceu no vídeo, no post ou na aula para abrir o material.",
	ButtonLabel: "Acessar material",
}

func (mod *Module) ensureMaterialSettingsSchema() {
	if _, err := mod.db.Exec(`
		CREATE TABLE IF NOT EXISTS MaterialSettings (
			id VARCHAR(10) PRIMARY KEY,
			gateTitle VARCHAR(255) NOT NULL DEFAULT '',
			gateText VARCHAR(600) NOT NULL DEFAULT '',
			buttonLabel VARCHAR(80) NOT NULL DEFAULT ''
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
	`); err != nil {
		log.Fatal("❌ Erro ao criar tabela MaterialSettings:", err)
	}
}

// mod.loadMaterialSettings devolve os textos salvos, com o padrão no lugar do que estiver em branco.
func (mod *Module) materialSettingsStore() settings.Singleton {
	return settings.Singleton{DB: mod.db, Table: "MaterialSettings", Columns: []string{"gateTitle", "gateText", "buttonLabel"}}
}

func (mod *Module) loadMaterialSettings() (MaterialSettings, error) {
	var s MaterialSettings
	if _, err := mod.materialSettingsStore().Load(&s.GateTitle, &s.GateText, &s.ButtonLabel); err != nil {
		return s, err
	}
	return withMaterialDefaults(s), nil
}

func withMaterialDefaults(s MaterialSettings) MaterialSettings {
	s.GateTitle = text.FirstNonEmpty(strings.TrimSpace(s.GateTitle), defaultMaterialSettings.GateTitle)
	s.GateText = text.FirstNonEmpty(strings.TrimSpace(s.GateText), defaultMaterialSettings.GateText)
	s.ButtonLabel = text.FirstNonEmpty(strings.TrimSpace(s.ButtonLabel), defaultMaterialSettings.ButtonLabel)
	return s
}

func validateMaterialSettings(s *MaterialSettings) string {
	s.GateTitle, s.GateText, s.ButtonLabel = strings.TrimSpace(s.GateTitle), strings.TrimSpace(s.GateText), strings.TrimSpace(s.ButtonLabel)
	switch {
	case len([]rune(s.GateTitle)) > 255:
		return "o título passa de 255 caracteres"
	case len([]rune(s.GateText)) > 600:
		return "o texto passa de 600 caracteres"
	case len([]rune(s.ButtonLabel)) > 80:
		return "o texto do botão passa de 80 caracteres"
	}
	return ""
}

// GET/PUT /api/materials/settings (admin). Campo em branco volta ao texto padrão.
func (mod *Module) handleMaterialSettings(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		s, err := mod.loadMaterialSettings()
		if err != nil {
			httpx.Err(w, err)
			return
		}
		httpx.JSON(w, http.StatusOK, map[string]any{"settings": s, "defaults": defaultMaterialSettings})
	case http.MethodPut:
		r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
		var s MaterialSettings
		if err := json.NewDecoder(r.Body).Decode(&s); err != nil {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		if msg := validateMaterialSettings(&s); msg != "" {
			httpx.JSON(w, http.StatusBadRequest, map[string]string{"error": msg})
			return
		}
		if err := mod.materialSettingsStore().Save(s.GateTitle, s.GateText, s.ButtonLabel); err != nil {
			httpx.Err(w, err)
			return
		}
		mod.deps.NotifySite([]string{"/materiais"})
		httpx.JSON(w, http.StatusOK, map[string]any{"settings": withMaterialDefaults(s), "defaults": defaultMaterialSettings})
	default:
		httpx.MethodNotAllowed(w)
	}
}

// GET /api/public/materials/settings (o site, sem login): os textos da tela de código.
func (mod *Module) handlePublicMaterialSettings(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		httpx.MethodNotAllowed(w)
		return
	}
	s, err := mod.loadMaterialSettings()
	if err != nil {
		httpx.Err(w, err)
		return
	}
	httpx.JSON(w, http.StatusOK, s)
}
