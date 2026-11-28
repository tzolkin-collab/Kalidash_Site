package main

import (
	"database/sql"
	"encoding/json"
	"errors"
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

func ensureMaterialSettingsSchema() {
	if _, err := db.Exec(`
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

// loadMaterialSettings devolve os textos salvos, com o padrão no lugar do que estiver em branco.
func loadMaterialSettings() (MaterialSettings, error) {
	var s MaterialSettings
	err := db.QueryRow(`SELECT gateTitle, gateText, buttonLabel FROM MaterialSettings WHERE id = 'global'`).Scan(&s.GateTitle, &s.GateText, &s.ButtonLabel)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return s, err
	}
	return withMaterialDefaults(s), nil
}

func withMaterialDefaults(s MaterialSettings) MaterialSettings {
	s.GateTitle = firstNonEmpty(strings.TrimSpace(s.GateTitle), defaultMaterialSettings.GateTitle)
	s.GateText = firstNonEmpty(strings.TrimSpace(s.GateText), defaultMaterialSettings.GateText)
	s.ButtonLabel = firstNonEmpty(strings.TrimSpace(s.ButtonLabel), defaultMaterialSettings.ButtonLabel)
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
func handleMaterialSettings(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		s, err := loadMaterialSettings()
		if err != nil {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"settings": s, "defaults": defaultMaterialSettings})
	case http.MethodPut:
		r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
		var s MaterialSettings
		if err := json.NewDecoder(r.Body).Decode(&s); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		if msg := validateMaterialSettings(&s); msg != "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": msg})
			return
		}
		if _, err := db.Exec(`INSERT INTO MaterialSettings (id, gateTitle, gateText, buttonLabel) VALUES ('global', ?, ?, ?)
			ON DUPLICATE KEY UPDATE gateTitle = VALUES(gateTitle), gateText = VALUES(gateText), buttonLabel = VALUES(buttonLabel)`,
			s.GateTitle, s.GateText, s.ButtonLabel); err != nil {
			writeErr(w, err)
			return
		}
		notifySite([]string{"/materiais"})
		writeJSON(w, http.StatusOK, map[string]any{"settings": withMaterialDefaults(s), "defaults": defaultMaterialSettings})
	default:
		methodNotAllowed(w)
	}
}

// GET /api/public/materials/settings (o site, sem login): os textos da tela de código.
func handlePublicMaterialSettings(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		methodNotAllowed(w)
		return
	}
	s, err := loadMaterialSettings()
	if err != nil {
		writeErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, s)
}
