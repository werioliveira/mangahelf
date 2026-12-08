package authz

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Perm string

const (
	AdminView         Perm = "admin.view"
	SeriesManage      Perm = "series.manage"
	SeriesView        Perm = "series.view"
	SeriesEdit        Perm = "series.edit"
	ChapterPublish    Perm = "chapter.publish"
	ChapterManage     Perm = "chapter.manage"
	ChapterView       Perm = "chapter.view"
	ChapterSetAccess  Perm = "chapter.set_access"
	ContentReadVIP    Perm = "content.read_vip"
	MediaManage       Perm = "media.manage"
	MediaUpload       Perm = "media.upload"
	UserView          Perm = "user.view"
	UserBan           Perm = "user.ban"
	UserManage        Perm = "user.manage"
	UserAssignRole    Perm = "user.assign_role"
	RoleManage        Perm = "role.manage"
	RoleAssign        Perm = "role.assign"
	RoleView          Perm = "role.view"
	VIPManage         Perm = "vip.manage"
	VIPView           Perm = "vip.view"
	ReportHandle      Perm = "report.handle"
	ReportView        Perm = "report.view"
	AuditView         Perm = "audit.view"
	InstanceConfigure Perm = "instance.configure"
	SystemView        Perm = "system.view"
	SearchManage      Perm = "search.manage"
	SearchView        Perm = "search.view"
	SettingsManage    Perm = "settings.manage"
	SettingsView      Perm = "settings.view"
	ContentTagManage  Perm = "content_tag.manage"
	ContentTagView    Perm = "content_tag.view"
)

type ScopeKind int

const (
	Global ScopeKind = iota
	Group
)

type Def struct {
	Key         Perm
	Description string
	Scopes      []ScopeKind
	RequiresMFA bool
}

var Catalog = []Def{
	{AdminView, "Acesso ao painel administrativo", []ScopeKind{Global}, true},
	{SeriesManage, "Criar, editar e excluir séries", []ScopeKind{Global, Group}, false},
	{SeriesView, "Visualizar séries", []ScopeKind{Global, Group}, false},
	{SeriesEdit, "Editar séries", []ScopeKind{Global, Group}, false},
	{ChapterPublish, "Publicar capítulos", []ScopeKind{Global, Group}, false},
	{ChapterManage, "Gerenciar capítulos", []ScopeKind{Global, Group}, false},
	{ChapterView, "Visualizar capítulos", []ScopeKind{Global, Group}, false},
	{ChapterSetAccess, "Definir acesso de capítulos", []ScopeKind{Global, Group}, true},
	{ContentReadVIP, "Ler conteúdo VIP", []ScopeKind{Global, Group}, false},
	{MediaManage, "Gerenciar mídia", []ScopeKind{Global, Group}, false},
	{MediaUpload, "Fazer upload de mídia", []ScopeKind{Global, Group}, false},
	{UserView, "Visualizar usuários", []ScopeKind{Global}, false},
	{UserBan, "Banir usuários", []ScopeKind{Global}, true},
	{UserManage, "Gerenciar usuários", []ScopeKind{Global}, true},
	{UserAssignRole, "Atribuir roles a usuários", []ScopeKind{Global, Group}, true},
	{RoleManage, "Criar/editar roles", []ScopeKind{Global}, true},
	{RoleAssign, "Atribuir roles", []ScopeKind{Global, Group}, true},
	{RoleView, "Visualizar roles", []ScopeKind{Global}, false},
	{VIPManage, "Gerenciar assinaturas VIP", []ScopeKind{Global}, true},
	{VIPView, "Visualizar assinaturas VIP", []ScopeKind{Global}, false},
	{ReportHandle, "Processar denúncias", []ScopeKind{Global, Group}, false},
	{ReportView, "Visualizar denúncias", []ScopeKind{Global, Group}, false},
	{AuditView, "Visualizar logs de auditoria", []ScopeKind{Global}, true},
	{InstanceConfigure, "Configurar a instância", []ScopeKind{Global}, true},
	{SystemView, "Visualizar status do sistema", []ScopeKind{Global}, false},
	{SearchManage, "Gerenciar configurações de busca", []ScopeKind{Global}, false},
	{SearchView, "Visualizar configurações de busca", []ScopeKind{Global}, false},
	{SettingsManage, "Gerenciar configurações", []ScopeKind{Global}, true},
	{SettingsView, "Visualizar configurações", []ScopeKind{Global}, false},
	{ContentTagManage, "Gerenciar tags de conteúdo", []ScopeKind{Global}, false},
	{ContentTagView, "Visualizar tags de conteúdo", []ScopeKind{Global}, false},
}

func (d Def) allowsScope(k ScopeKind) bool {
	for _, s := range d.Scopes {
		if s == k {
			return true
		}
	}
	return false
}

func CatalogMap() map[Perm]Def {
	m := make(map[Perm]Def, len(Catalog))
	for _, d := range Catalog {
		m[d.Key] = d
	}
	return m
}

func SyncCatalog(ctx context.Context, db *pgxpool.Pool) error {
	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	for _, d := range Catalog {
		scopes := make([]string, len(d.Scopes))
		for i, s := range d.Scopes {
			scopes[i] = s.String()
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO permissions (key, desc_text, scopes, requires_mfa)
			VALUES ($1, $2, $3, $4)
			ON CONFLICT (key) DO UPDATE SET
				desc_text = EXCLUDED.desc_text,
				scopes = EXCLUDED.scopes,
				requires_mfa = EXCLUDED.requires_mfa
		`, d.Key, d.Description, scopes, d.RequiresMFA)
		if err != nil {
			return err
		}
	}

	// Garantir que o role admin tenha todas as permissões (incluindo novas adicionadas ao catalogo)
	_, err = tx.Exec(ctx, `
		INSERT INTO role_permissions (role_id, permission_key)
		SELECT r.id, p.key
		FROM roles r CROSS JOIN permissions p
		WHERE r.name = 'admin'
		ON CONFLICT DO NOTHING
	`)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

func (k ScopeKind) String() string {
	switch k {
	case Global:
		return "global"
	case Group:
		return "group"
	}
	return "global"
}