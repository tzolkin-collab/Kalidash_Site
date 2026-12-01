package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Lugares de divulgação cadastrados pela equipe (admin > Tráfego > Orgânico > Links), além dos fixos do admin
// (CHANNELS em apps/admin/src/features/traffic/lib/campaignLinks.ts): um grupo, um parceiro, uma newsletter de
// terceiros… Cada lugar tem rede, nome, foto e as UTMs que os links dele levam:
//   utm_source = a rede ("instagram", "parceiro-x"), utm_medium = o tipo, utm_content = o lugar + "_" + ID da peça.
//
// Rotas (blog:read / blog:write, como os links):
//   GET    /api/blog/places        lista os ativos
//   POST   /api/blog/places        cadastra; rede + lugar repetidos devolvem o que já existe
//   DELETE /api/blog/places/{id}   arquiva (os links já criados continuam valendo)

const organicPlaceSchema = `
CREATE TABLE IF NOT EXISTS OrganicPlace (
	id VARCHAR(16) PRIMARY KEY,
	network VARCHAR(60) NOT NULL,
	place VARCHAR(80) NOT NULL,
	source VARCHAR(40) NOT NULL,
	medium VARCHAR(40) NOT NULL,
	content VARCHAR(40) NOT NULL,
	imageUrl VARCHAR(500) NOT NULL DEFAULT '',
	createdBy VARCHAR(160) NOT NULL DEFAULT '',
	archivedAt DATETIME NULL,
	createdAt DATETIME NOT NULL,
	UNIQUE KEY uq_place_utm (source, content)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

func ensureOrganicPlaceSchema() {
	if _, err := db.Exec(organicPlaceSchema); err != nil {
		log.Fatal("❌ Erro ao criar tabela OrganicPlace:", err)
	}
}

type OrganicPlace struct {
	ID       string `json:"id"`
	Network  string `json:"network"`
	Place    string `json:"place"`
	Source   string `json:"source"`
	Medium   string `json:"medium"`
	Content  string `json:"content"`
	ImageURL string `json:"imageUrl"`
}

// utm_source e utm_content de um lugar: minúsculas, números e hífen. Sem "_": no utm_content ele separa o lugar do ID
// da peça ("grupo-vip_cr7k2m").
var placeSlugRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,39}$`)

var placeMediums = map[string]bool{"social": true, "messaging": true, "email": true, "referral": true, "community": true}

// presetPlaces: rede|lugar dos fixos do admin, que não podem ser cadastrados de novo com outro nome.
var presetPlaces = map[string]bool{
	"instagram|bio": true, "instagram|stories": true, "instagram|comentario": true, "instagram|dm": true,
	"linkedin|post": true, "linkedin|comentario": true, "linkedin|perfil": true,
	"whatsapp|lista": true, "whatsapp|grupo": true, "whatsapp|direto": true, "whatsapp|status": true,
	"youtube|descricao": true, "tiktok|bio": true, "email|assinatura": true,
}

func (in OrganicPlace) clean() (OrganicPlace, error) {
	p := OrganicPlace{
		Network: clean(in.Network, 60),
		Place:   clean(in.Place, 80),
		Source:  strings.ToLower(strings.TrimSpace(in.Source)),
		Medium:  strings.ToLower(strings.TrimSpace(in.Medium)),
		Content: strings.ToLower(strings.TrimSpace(in.Content)),
	}
	if p.Network == "" || p.Place == "" {
		return p, errors.New("rede e nome do lugar são obrigatórios")
	}
	if !placeSlugRe.MatchString(p.Source) || !placeSlugRe.MatchString(p.Content) {
		return p, errors.New("rede e lugar viram UTM: use letras, números e hífen")
	}
	if !placeMediums[p.Medium] {
		return p, errors.New("tipo inválido")
	}
	if presetPlaces[p.Source+"|"+p.Content] {
		return p, errors.New("esse lugar já existe na lista")
	}
	img, ok := webURL(in.ImageURL)
	if !ok {
		return p, errors.New("endereço da foto inválido")
	}
	p.ImageURL = img
	return p, nil
}

func registerOrganicPlaceRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/blog/places", enableCORS(handleOrganicPlaces))
	mux.HandleFunc("/api/blog/places/{id}", enableCORS(handleOrganicPlaceByID))
}

const placeCols = `id, network, place, source, medium, content, imageUrl`

func scanPlace(sc interface{ Scan(...any) error }) (OrganicPlace, error) {
	var p OrganicPlace
	err := sc.Scan(&p.ID, &p.Network, &p.Place, &p.Source, &p.Medium, &p.Content, &p.ImageURL)
	return p, err
}

func listOrganicPlaces() ([]OrganicPlace, error) {
	rows, err := db.Query(`SELECT ` + placeCols + ` FROM OrganicPlace WHERE archivedAt IS NULL ORDER BY network, place LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []OrganicPlace{}
	for rows.Next() {
		p, err := scanPlace(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func handleOrganicPlaces(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		list, err := listOrganicPlaces()
		if err != nil {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, list)
	case http.MethodPost:
		var in OrganicPlace
		r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "corpo inválido"})
			return
		}
		p, err := in.clean()
		if err != nil {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"error": err.Error()})
			return
		}
		// Já existe (ativo ou arquivado) com as mesmas UTMs: volta à vida com o nome e a foto novos, sem duplicar.
		cur, err := scanPlace(db.QueryRow(`SELECT `+placeCols+` FROM OrganicPlace WHERE source = ? AND content = ?`, p.Source, p.Content))
		switch {
		case err == nil:
			if _, err := db.Exec(`UPDATE OrganicPlace SET network = ?, place = ?, medium = ?, imageUrl = IF(? = '', imageUrl, ?), archivedAt = NULL WHERE id = ?`,
				p.Network, p.Place, p.Medium, p.ImageURL, p.ImageURL, cur.ID); err != nil {
				writeErr(w, err)
				return
			}
			p.ID = cur.ID
			if p.ImageURL == "" {
				p.ImageURL = cur.ImageURL
			}
			writeJSON(w, http.StatusOK, p)
			return
		case !errors.Is(err, sql.ErrNoRows):
			writeErr(w, err)
			return
		}
		actor := clean(actorName(r), 160)
		p.ID, err = insertWithFreshID(func() string { return "pl" + newLinkCode(6) }, func(id string) error {
			_, err := db.Exec(`INSERT INTO OrganicPlace (id, network, place, source, medium, content, imageUrl, createdBy, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				id, p.Network, p.Place, p.Source, p.Medium, p.Content, p.ImageURL, actor, time.Now().UTC())
			return err
		})
		if err != nil {
			writeErr(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, p)
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func handleOrganicPlaceByID(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idRe.MatchString(id) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id inválido"})
		return
	}
	if r.Method != http.MethodDelete {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	res, err := db.Exec(`UPDATE OrganicPlace SET archivedAt = ? WHERE id = ? AND archivedAt IS NULL`, time.Now().UTC(), id)
	if err != nil {
		writeErr(w, err)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		writeErr(w, errNotFound)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
