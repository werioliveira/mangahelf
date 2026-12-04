package httpapi

import (
	"database/sql"
	"net/http"

	"github.com/mangashelf/mangashelf/internal/authz"
)

type RoleResponse struct {
	ID          string   `json:"id"`
	Name        string   `json:"name"`
	Position    int      `json:"position"`
	System      bool     `json:"system"`
	Permissions []string `json:"permissions"`
	GroupID     string   `json:"group_id,omitempty"`
}

type RolesHandler struct {
	db *sql.DB
}

func NewRolesHandler(db *sql.DB) *RolesHandler {
	return &RolesHandler{db: db}
}

func (h *RolesHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/admin/roles", authz.Require(authz.RoleView, authz.GlobalScopeFn()), h.listRoles)
}

func (h *RolesHandler) listRoles(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	rows, err := h.db.QueryContext(ctx, `
		SELECT r.id, r.name, r.position, r.system, r.group_id
		FROM roles r
		ORDER BY r.position ASC, r.name ASC
	`)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	type roleRow struct {
		ID       string
		Name     string
		Position int
		System   bool
		GroupID  sql.NullString
	}

	var roles []roleRow
	for rows.Next() {
		var r roleRow
		if err := rows.Scan(&r.ID, &r.Name, &r.Position, &r.System, &r.GroupID); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		roles = append(roles, r)
	}
	if err := rows.Err(); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	roleIDs := make([]string, len(roles))
	for i, r := range roles {
		roleIDs[i] = r.ID
	}

	permMap := make(map[string][]string)
	if len(roleIDs) > 0 {
		placeholders := make([]string, len(roleIDs))
		args := make([]any, len(roleIDs))
		for i, id := range roleIDs {
			placeholders[i] = "$" + itoa(i+1)
			args[i] = id
		}

		query := `
			SELECT rp.role_id, rp.permission_key
			FROM role_permissions rp
			WHERE rp.role_id IN (` + join(placeholders, ",") + `)
		`
		permRows, err := h.db.QueryContext(ctx, query, args...)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		defer permRows.Close()

		for permRows.Next() {
			var roleID, permKey string
			if err := permRows.Scan(&roleID, &permKey); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			permMap[roleID] = append(permMap[roleID], permKey)
		}
		if err := permRows.Err(); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
	}

	out := make([]RoleResponse, len(roles))
	for i, r := range roles {
		gid := ""
		if r.GroupID.Valid {
			gid = r.GroupID.String
		}
		out[i] = RoleResponse{
			ID:          r.ID,
			Name:        r.Name,
			Position:    r.Position,
			System:      r.System,
			Permissions: permMap[r.ID],
			GroupID:     gid,
		}
	}

	writeJSON(w, http.StatusOK, out)
}

func itoa(n int) string {
	var buf [20]byte
	i := len(buf)
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		buf[i] = '-'
	}
	return string(buf[i:])
}

func join(elems []string, sep string) string {
	if len(elems) == 0 {
		return ""
	}
	n := len(sep) * (len(elems) - 1)
	for _, e := range elems {
		n += len(e)
	}
	b := make([]byte, n)
	copy(b, elems[0])
	off := len(elems[0])
	for _, e := range elems[1:] {
		copy(b[off:], sep)
		off += len(sep)
		copy(b[off:], e)
		off += len(e)
	}
	return string(b)
}
