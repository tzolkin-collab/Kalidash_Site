package main

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"kalidash-logs/internal/platform/migrate"
	"kalidash-logs/internal/platform/storage"
	"kalidash-logs/internal/platform/text"
	"log"
	"mime"
	"net/http"
	"path/filepath"
	"strings"
	"time"
)

// Proposta em PDF anexada à oportunidade e exclusão da oportunidade (pedido da Carol, 01/12/2026).
//
//   - POST   /api/leads/proposal?id=…  (multipart, campo "file") sobe o PDF para o R2 (o mesmo storage das imagens
//     do blog e dos arquivos dos materiais, docs/r2-setup.md) e grava endereço, nome, tamanho e data na oportunidade.
//     Mandar outro PDF troca o anexo.
//   - DELETE /api/leads/proposal?id=…  tira o anexo da oportunidade (o arquivo fica no storage: o Uploader só sobe).
//   - DELETE /api/leads?id=…           exclui a oportunidade com as notas e as tarefas dela. Não tem volta.
//
// Todas exigem leads:write, ou opportunities:own e ser o responsável (routeScope cobre /api/leads*; canTouchOpportunity
// confere o dono). O histórico (ChangeLog) é gravado pela tela, como as outras mudanças da ficha.
//
// O bucket do R2 é público: o endereço do PDF só não é adivinhável (128 bits aleatórios na chave). Quem tiver o link
// abre o arquivo, como acontece com um anexo de e-mail encaminhado.

const maxProposalBytes = 20 << 20 // 20 MB: uma proposta com imagens cabe com folga

// oppProposalReady: as colunas da proposta existem (ensureProposalColumns rodou sem erro). Sem elas a oportunidade
// continua funcionando e a rota de anexo responde 503.
var oppProposalReady bool

var proposalColumns = []colSpec{
	{Table: "Opportunity", Name: "proposalUrl", DDL: "VARCHAR(1000) NULL"},
	{Table: "Opportunity", Name: "proposalName", DDL: "VARCHAR(255) NULL"},
	{Table: "Opportunity", Name: "proposalSize", DDL: "BIGINT NULL"},
	{Table: "Opportunity", Name: "proposalAt", DDL: "DATETIME NULL"},
}

// ensureProposalColumns é idempotente e tolerante (só ADD COLUMN, tudo NULL): se falhar, a API sobe sem o anexo.
func ensureProposalColumns() {
	if err := migrate.AddColumns(db, proposalColumns...); err != nil {
		log.Println("⚠️ colunas da proposta em Opportunity:", err)
		oppProposalReady = false
		return
	}
	oppProposalReady = true
}

// isPDF confere pelo CONTEÚDO: o cabeçalho %PDF- fica no começo do arquivo (a norma aceita lixo antes, até 1 KB).
func isPDF(data []byte) bool {
	head := data
	if len(head) > 1024 {
		head = head[:1024]
	}
	return bytes.Contains(head, []byte("%PDF-"))
}

// proposalFileName deixa o nome guardado só com letras, números, hífen e sublinhado, terminado em .pdf.
func proposalFileName(name string) string {
	base := strings.TrimSuffix(filepath.Base(strings.ReplaceAll(name, `\`, "/")), filepath.Ext(name))
	if !strings.ContainsAny(text.Fold(base), "abcdefghijklmnopqrstuvwxyz0123456789") {
		return "proposta.pdf" // Slugify inventaria "artigo-…" para um nome sem letras
	}
	slug := strings.Trim(text.Trunc(text.Slugify(base), 80), "-")
	if slug == "" {
		slug = "proposta"
	}
	return slug + ".pdf"
}

// proposalDisplayName: o nome que a pessoa vê (o original, sem pasta, com .pdf).
func proposalDisplayName(name string) string {
	base := strings.TrimSpace(filepath.Base(strings.ReplaceAll(name, `\`, "/")))
	if base == "" || base == "." || base == "/" {
		base = "proposta.pdf"
	}
	if !strings.EqualFold(filepath.Ext(base), ".pdf") {
		base += ".pdf"
	}
	return text.Trunc(base, 200)
}

func proposalKey(fileName string) string {
	return fmt.Sprintf("propostas/%d-%s/%s", time.Now().Unix(), storage.RandomToken(16), fileName)
}

func handleOpportunityProposal(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.URL.Query().Get("id"))
	if r.Method != http.MethodPost && r.Method != http.MethodDelete {
		http.Error(w, "Método não permitido", http.StatusMethodNotAllowed)
		return
	}
	if !idRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Informe o id da oportunidade (?id=)."})
		return
	}
	if !oppProposalReady {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "O anexo de proposta ainda não está disponível no servidor."})
		return
	}
	if !canTouchOpportunity(w, r, id, true) { // opportunities:own: só a do próprio responsável
		return
	}
	if _, found, err := oppOwner(id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	} else if !found {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Oportunidade não encontrada"})
		return
	}

	if r.Method == http.MethodDelete {
		if _, err := db.Exec(`UPDATE Opportunity SET proposalUrl = NULL, proposalName = NULL, proposalSize = NULL, proposalAt = NULL, updatedAt = ? WHERE id = ?`, time.Now(), id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeOpportunity(w, id)
		return
	}

	if uploader == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Upload não configurado no servidor (faltam as variáveis do R2)."})
		return
	}
	if !allowRateLimit("upload:"+clientIP(r), storage.UploadsPerMinute, time.Now()) { // mesma cota do blog e dos materiais
		w.Header().Set("Retry-After", "60")
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "Muitos envios em pouco tempo. Tente de novo em instantes."})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxProposalBytes+(1<<20))
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Arquivo maior que 20 MB ou formulário inválido."})
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Envie o PDF no campo 'file'."})
		return
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxProposalBytes+1))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Não foi possível ler o arquivo."})
		return
	}
	if len(data) > maxProposalBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Arquivo maior que 20 MB."})
		return
	}
	if !strings.EqualFold(filepath.Ext(hdr.Filename), ".pdf") || !isPDF(data) {
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "Envie a proposta em PDF."})
		return
	}

	name := proposalFileName(hdr.Filename)
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	url, err := uploader.Put(ctx, storage.Object{
		Key: proposalKey(name), Body: data, ContentType: "application/pdf",
		// inline: "Ver" abre no leitor de PDF do navegador; o nome vale para quem salvar
		ContentDisposition: mime.FormatMediaType("inline", map[string]string{"filename": name}),
	})
	if err != nil {
		log.Println("Erro ao subir a proposta pro R2:", err)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "Não foi possível subir o arquivo pro storage."})
		return
	}
	if _, err := db.Exec(`UPDATE Opportunity SET proposalUrl = ?, proposalName = ?, proposalSize = ?, proposalAt = ?, updatedAt = ? WHERE id = ?`,
		url, proposalDisplayName(hdr.Filename), len(data), time.Now().UTC(), time.Now(), id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeOpportunity(w, id)
}

func writeOpportunity(w http.ResponseWriter, id string) {
	o, err := getOpportunity(id)
	if errors.Is(err, errNotFound) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Oportunidade não encontrada"})
		return
	} else if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, o)
}

// deleteOpportunity: DELETE /api/leads?id=…. Some a oportunidade, as notas e as tarefas dela (numa transação).
// O lead que a originou continua como está (qualificado), só sem a oportunidade para abrir.
func deleteOpportunity(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.URL.Query().Get("id"))
	if !idRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Informe o id da oportunidade (?id=)."})
		return
	}
	if !canTouchOpportunity(w, r, id, true) { // opportunities:own: só a do próprio responsável
		return
	}
	var title string
	if err := db.QueryRow(`SELECT title FROM Opportunity WHERE id = ?`, id).Scan(&title); errors.Is(err, sql.ErrNoRows) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Oportunidade não encontrada"})
		return
	} else if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	tx, err := db.Begin()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()
	stmts := []string{`DELETE FROM Note WHERE opportunityId = ?`}
	if workflowEnabled() {
		stmts = append(stmts, `DELETE FROM Task WHERE entityKind = 'opportunity' AND entityId = ?`)
	}
	stmts = append(stmts, `DELETE FROM Opportunity WHERE id = ?`)
	for _, q := range stmts {
		if _, err := tx.Exec(q, id); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}
	if err := tx.Commit(); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted", "id": id, "title": title})
}
