package main

import (
	"database/sql"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"kalidash-logs/internal/materials"
	"kalidash-logs/internal/newsletter"
	"kalidash-logs/internal/platform/storage"
	"kalidash-logs/internal/siteforms"
)

// Passe do visitante (03/12): quem envia qualquer formulário do site (diagnóstico, inscrição do blog, material)
// recebe um passe, que o navegador guarda. Com ele, o formulário de um material que tem a regra "quem já deixou os
// dados não preenche de novo" ligada (admin > Formulários) é enviado sem a pessoa digitar: a API troca o passe
// pelos dados guardados e segue o caminho de sempre (lead ou inscrição, com a origem do material), então o pedido
// do material continua aparecendo no CRM. O passe é aleatório, nunca devolve os dados ao navegador e vale 180 dias.

const visitorPassDays = 180

type visitorPass struct{ Name, Email, Phone string }

func ensureVisitorSchema() {
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS SiteVisitorPass (
		token VARCHAR(64) NOT NULL PRIMARY KEY,
		name VARCHAR(160) NOT NULL,
		email VARCHAR(191) NOT NULL,
		phone VARCHAR(40) NOT NULL DEFAULT '',
		createdAt DATETIME NOT NULL,
		INDEX idx_visitor_pass_created (createdAt)
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`); err != nil {
		log.Fatal("❌ Erro ao criar tabela SiteVisitorPass:", err)
	}
}

// visitorPassLoad e visitorPassSave: trocáveis nos testes.
var visitorPassLoad = func(token string) (visitorPass, bool, error) {
	var p visitorPass
	if db == nil || len(token) < 32 || len(token) > 64 {
		return p, false, nil
	}
	err := db.QueryRow(`SELECT name, email, phone FROM SiteVisitorPass WHERE token = ? AND createdAt > ?`,
		token, time.Now().AddDate(0, 0, -visitorPassDays)).Scan(&p.Name, &p.Email, &p.Phone)
	if errors.Is(err, sql.ErrNoRows) {
		return p, false, nil
	}
	return p, err == nil, err
}

var visitorPassSave = func(p visitorPass) (string, error) {
	if db == nil { // testes sem banco
		return "", nil
	}
	token := storage.RandomToken(24)
	if len(token) < 32 {
		return "", errors.New("não consegui gerar o passe do visitante")
	}
	_, err := db.Exec(`INSERT INTO SiteVisitorPass (token, name, email, phone, createdAt) VALUES (?, ?, ?, ?, ?)`,
		token, p.Name, p.Email, p.Phone, time.Now())
	return token, err
}

// skipRuleOf: a regra de pular do formulário que o material pede (trocável nos testes).
var skipRuleOf = func(slug string) (string, error) {
	formID, requireForm, err := siteMaterials().FormOf(slug)
	if err != nil || !requireForm {
		return siteforms.SkipOff, err
	}
	return siteFormsModule().Skip(formID)
}

// formRequiredCode: o passe não serve para este material; o site mostra o formulário.
const formRequiredCode = "form_required"

// reuseVisitor preenche o envio com os dados do passe, quando a regra do formulário do material deixa. Devolve
// false quando a pessoa precisa preencher o formulário (passe vencido, regra desligada, falta o WhatsApp).
func reuseVisitor(in *leadInput, slug string) (bool, error) {
	pass, ok, err := visitorPassLoad(strings.TrimSpace(in.Visitor))
	if err != nil || !ok {
		return false, err
	}
	rule, err := skipRuleOf(slug)
	if err != nil {
		return false, err
	}
	switch {
	case rule == siteforms.SkipOff:
		return false, nil
	case pass.Phone == "" && rule != siteforms.SkipContact:
		return false, nil
	case pass.Phone == "":
		// Só nome e e-mail (inscrição do blog): o pedido entra na lista da newsletter, como o do banner do artigo.
		in.Source = newsletter.Source + "-material-" + slug
	default:
		in.Source = materials.SourcePrefix + slug
	}
	in.Name, in.Email, in.Phone = pass.Name, pass.Email, pass.Phone
	in.Challenge, in.Answers, in.Reused = "", nil, true
	return true, nil
}

// visitorPassFor devolve o passe que o navegador deve guardar depois deste envio. Quem já tinha um passe com
// WhatsApp e agora só deu nome e e-mail (inscrição do blog) fica com o passe antigo, que vale mais.
func visitorPassFor(in leadInput) string {
	if old := strings.TrimSpace(in.Visitor); old != "" {
		if p, ok, err := visitorPassLoad(old); err == nil && ok && strings.EqualFold(p.Email, in.Email) && (p.Phone != "" || in.Phone == "") {
			return old
		}
	}
	token, err := visitorPassSave(visitorPass{Name: in.Name, Email: in.Email, Phone: in.Phone})
	if err != nil {
		log.Println("⚠️ passe do visitante:", err)
		return ""
	}
	return token
}

func writeFormRequired(w http.ResponseWriter) {
	writeJSON(w, http.StatusConflict, map[string]string{"error": "Preencha o formulário para abrir o material.", "code": formRequiredCode})
}
