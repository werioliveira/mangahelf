package httpapi

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/mangashelf/mangashelf/internal/authz"
	"github.com/mangashelf/mangashelf/internal/services"
)

type VipHandler struct {
	vipSvc  *services.VipService
	authSvc *services.AuthService
}

func NewVipHandler(vipSvc *services.VipService, authSvc *services.AuthService) *VipHandler {
	return &VipHandler{
		vipSvc:  vipSvc,
		authSvc: authSvc,
	}
}

func (h *VipHandler) RegisterRoutes(r *authz.Router) {
	r.HandlePolicy(http.MethodGet, "/vip/plans", authz.Authenticated(), h.listPlans)
	r.HandlePolicy(http.MethodPost, "/vip/plans", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.createPlan)
	r.HandlePolicy(http.MethodPost, "/vip/grant", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.grantVip)
	r.HandlePolicy(http.MethodPost, "/vip/voucher", authz.Authenticated(), h.redeemVoucher)
	r.HandlePolicy(http.MethodPost, "/vip/vouchers", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.createVoucher)
	r.HandlePolicy(http.MethodGet, "/vip/me", authz.Authenticated(), h.me)

	r.HandlePolicy(http.MethodGet, "/admin/vip/plans", authz.Require(authz.VIPView, authz.GlobalScopeFn()), h.listPlans)
	r.HandlePolicy(http.MethodPost, "/admin/vip/plans", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.createPlan)
	r.HandlePolicy(http.MethodPatch, "/admin/vip/plans/{id}", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.updatePlan)
	r.HandlePolicy(http.MethodDelete, "/admin/vip/plans/{id}", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.deletePlan)

	r.HandlePolicy(http.MethodGet, "/admin/vip/vouchers", authz.Require(authz.VIPView, authz.GlobalScopeFn()), h.listVouchers)
	r.HandlePolicy(http.MethodPost, "/admin/vip/vouchers", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.createVoucher)

	r.HandlePolicy(http.MethodGet, "/admin/vip/coupons", authz.Require(authz.VIPView, authz.GlobalScopeFn()), h.listCoupons)
	r.HandlePolicy(http.MethodPost, "/admin/vip/coupons", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.createCoupon)
	r.HandlePolicy(http.MethodPost, "/vip/coupon", authz.Authenticated(), h.redeemCoupon)

	r.HandlePolicy(http.MethodGet, "/admin/vip/memberships", authz.Require(authz.VIPView, authz.GlobalScopeFn()), h.listMemberships)
	r.HandlePolicy(http.MethodPost, "/admin/vip/memberships/grant", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.grantMembership)
	r.HandlePolicy(http.MethodPost, "/admin/vip/memberships/revoke", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.revokeMembership)
	r.HandlePolicy(http.MethodPost, "/admin/vip/memberships/extend", authz.Require(authz.VIPManage, authz.GlobalScopeFn()), h.extendMembership)
}

func (h *VipHandler) listPlans(w http.ResponseWriter, r *http.Request) {
	plans, err := h.vipSvc.ListPlans(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, plans)
}

func (h *VipHandler) updatePlan(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "plan_id invalido", http.StatusBadRequest)
		return
	}

	var in services.VipPlanUpdate
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}

	if err := h.vipSvc.UpdatePlan(r.Context(), id, in); err != nil {
		if err.Error() == "plano nao encontrado" {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *VipHandler) deletePlan(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" {
		http.Error(w, "plan_id invalido", http.StatusBadRequest)
		return
	}
	if err := h.vipSvc.DeletePlan(r.Context(), id); err != nil {
		if err.Error() == "plano nao encontrado" {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *VipHandler) createPlan(w http.ResponseWriter, r *http.Request) {
	var in services.CreatePlanInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	plan, err := h.vipSvc.CreatePlan(r.Context(), in)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, plan)
}

func (h *VipHandler) grantVip(w http.ResponseWriter, r *http.Request) {
	var in services.GrantVipInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if err := h.vipSvc.GrantVip(r.Context(), in); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *VipHandler) redeemVoucher(w http.ResponseWriter, r *http.Request) {
	var in services.RedeemVoucherInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if err := h.vipSvc.RedeemVoucher(r.Context(), in); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *VipHandler) createVoucher(w http.ResponseWriter, r *http.Request) {
	type createVoucherInput struct {
		PlanID    string  `json:"plan_id"`
		MaxUses   int     `json:"max_uses"`
		ExpiresAt *string `json:"expires_at,omitempty"`
	}
	var in createVoucherInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.PlanID == "" {
		http.Error(w, "plan_id e obrigatorio", http.StatusBadRequest)
		return
	}
	if in.MaxUses <= 0 {
		in.MaxUses = 1
	}
	var expArg *time.Time
	if in.ExpiresAt != nil && *in.ExpiresAt != "" {
		t, err := time.Parse(time.RFC3339, *in.ExpiresAt)
		if err != nil {
			http.Error(w, "expires_at invalido (use RFC3339)", http.StatusBadRequest)
			return
		}
		expArg = &t
	}
	code, err := h.vipSvc.CreateVoucher(r.Context(), in.PlanID, in.MaxUses, expArg)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"code": code})
}

func (h *VipHandler) me(w http.ResponseWriter, r *http.Request) {
	userID, ok := h.authSvc.UserIDFromSession(r)
	if !ok {
		http.Error(w, "nao autenticado", http.StatusUnauthorized)
		return
	}
	status, err := h.vipSvc.GetVipStatus(r.Context(), userID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (h *VipHandler) listVouchers(w http.ResponseWriter, r *http.Request) {
	vouchers, err := h.vipSvc.ListVouchers(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, vouchers)
}

func (h *VipHandler) listMemberships(w http.ResponseWriter, r *http.Request) {
	memberships, err := h.vipSvc.ListMemberships(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, memberships)
}

type grantMembershipInput struct {
	UserID string `json:"user_id"`
	PlanID string `json:"plan_id"`
	Source string `json:"source,omitempty"`
}

func (h *VipHandler) grantMembership(w http.ResponseWriter, r *http.Request) {
	var in grantMembershipInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.UserID == "" || in.PlanID == "" {
		http.Error(w, "user_id e plan_id sao obrigatorios", http.StatusBadRequest)
		return
	}
	if in.Source == "" {
		in.Source = "admin"
	}
	if err := h.vipSvc.GrantVip(r.Context(), services.GrantVipInput{UserID: in.UserID, PlanID: in.PlanID, Source: in.Source}); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type revokeMembershipInput struct {
	MembershipID string `json:"membership_id"`
}

func (h *VipHandler) revokeMembership(w http.ResponseWriter, r *http.Request) {
	var in revokeMembershipInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.MembershipID == "" {
		http.Error(w, "membership_id e obrigatorio", http.StatusBadRequest)
		return
	}
	if err := h.vipSvc.RevokeMembership(r.Context(), in.MembershipID); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type extendMembershipInput struct {
	MembershipID string `json:"membership_id"`
	ExtraDays    int    `json:"extra_days"`
}

func (h *VipHandler) extendMembership(w http.ResponseWriter, r *http.Request) {
	var in extendMembershipInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.MembershipID == "" {
		http.Error(w, "membership_id e obrigatorio", http.StatusBadRequest)
		return
	}
	if err := h.vipSvc.ExtendMembership(r.Context(), in.MembershipID, in.ExtraDays); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *VipHandler) listCoupons(w http.ResponseWriter, r *http.Request) {
	coupons, err := h.vipSvc.ListCoupons(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, coupons)
}

func (h *VipHandler) createCoupon(w http.ResponseWriter, r *http.Request) {
	type createCouponInput struct {
		PlanID          string  `json:"plan_id"`
		DiscountPercent int     `json:"discount_percent"`
		MaxUses         int     `json:"max_uses"`
		ExpiresAt       *string `json:"expires_at,omitempty"`
	}
	var in createCouponInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if in.PlanID == "" {
		http.Error(w, "plan_id e obrigatorio", http.StatusBadRequest)
		return
	}
	if in.MaxUses <= 0 {
		in.MaxUses = 1
	}
	var expArg *time.Time
	if in.ExpiresAt != nil && *in.ExpiresAt != "" {
		t, err := time.Parse(time.RFC3339, *in.ExpiresAt)
		if err != nil {
			http.Error(w, "expires_at invalido (use RFC3339)", http.StatusBadRequest)
			return
		}
		expArg = &t
	}
	code, err := h.vipSvc.CreateCoupon(r.Context(), in.PlanID, in.DiscountPercent, in.MaxUses, expArg)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"code": code})
}

func (h *VipHandler) redeemCoupon(w http.ResponseWriter, r *http.Request) {
	var in services.RedeemCouponInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		http.Error(w, "body invalido", http.StatusBadRequest)
		return
	}
	if err := h.vipSvc.RedeemCoupon(r.Context(), in); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
