// Package httpapi 是合約系統的 HTTP 介面，型別由 contracts/contract/openapi.yaml 產生。
package httpapi

import (
	"net/http"

	"srm/contract-api/internal/api"
	"srm/contract-api/internal/contract"
	"srm/contract-api/internal/events"
	"srm/go-kit/auth"
	"srm/go-kit/web"
)

type server struct{ store *contract.Store }

func New(store *contract.Store, verifier *auth.Verifier) http.Handler {
	s := &server{store}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", web.Health("contract-api", store.Ping))
	// 閘道只轉送 /api/*，/internal/* 只有內部網路的服務打得到。
	mux.HandleFunc("POST /internal/request-awarded", s.requestAwarded)
	mux.Handle("GET /api/contract/contracts", web.Authenticated(verifier, s.list))
	mux.Handle("GET /api/contract/contracts/{id}", web.Authenticated(verifier, s.detail))
	mux.Handle("PUT /api/contract/contracts/{id}/terms", web.Authenticated(verifier, s.updateTerms))
	mux.Handle("POST /api/contract/contracts/{id}/actions", web.Authenticated(verifier, s.act))
	return mux
}

func (s *server) requestAwarded(w http.ResponseWriter, r *http.Request) {
	var in events.RequestAwarded
	err := web.ReadJSON(w, r, &in)
	if err == nil {
		err = s.store.Create(r.Context(), contract.Contract{
			ID:           in.RequestId,
			RequestNo:    in.RequestNo,
			Title:        in.Title,
			Spec:         in.Spec,
			Quantity:     in.Quantity,
			Unit:         in.Unit,
			Amount:       in.Amount,
			SupplierID:   in.SupplierId,
			SupplierName: in.SupplierName,
			BuyerName:    in.BuyerName,
			Terms:        contract.Terms{DeliveryDate: in.NeededBy},
		})
	}
	if err != nil {
		web.WriteError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *server) list(w http.ResponseWriter, r *http.Request, user auth.User) error {
	contracts, err := s.store.List(r.Context(), user)
	if err != nil {
		return err
	}
	out := make([]api.Contract, len(contracts))
	for i, c := range contracts {
		out[i] = toContract(c, user)
	}
	return web.WriteJSON(w, http.StatusOK, out)
}

func (s *server) updateTerms(w http.ResponseWriter, r *http.Request, user auth.User) error {
	var in api.UpdateTerms
	if err := web.ReadJSON(w, r, &in); err != nil {
		return err
	}
	terms := contract.Terms{
		DeliveryDate:   in.Terms.DeliveryDate,
		PaymentTerms:   in.Terms.PaymentTerms,
		WarrantyMonths: in.Terms.WarrantyMonths,
		Note:           in.Terms.Note,
	}
	if err := s.store.UpdateTerms(r.Context(), user, r.PathValue("id"), in.Version, terms); err != nil {
		return err
	}
	return s.detail(w, r, user)
}

func (s *server) act(w http.ResponseWriter, r *http.Request, user auth.User) error {
	var in api.ContractAction
	if err := web.ReadJSON(w, r, &in); err != nil {
		return err
	}
	if err := s.store.Act(r.Context(), user, r.PathValue("id"), in.Version, string(in.Action), in.Note); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (s *server) detail(w http.ResponseWriter, r *http.Request, user auth.User) error {
	c, history, err := s.store.Get(r.Context(), user, r.PathValue("id"))
	if err != nil {
		return err
	}
	out := api.ContractDetail{
		Contract: toContract(c, user),
		Spec:     c.Spec,
		CanEdit:  c.CanEdit(user),
		Terms: api.Terms{
			DeliveryDate:   c.Terms.DeliveryDate,
			PaymentTerms:   c.Terms.PaymentTerms,
			WarrantyMonths: c.Terms.WarrantyMonths,
			Note:           c.Terms.Note,
		},
		Events: make([]api.ContractEvent, len(history)),
	}
	for i, e := range history {
		out.Events[i] = api.ContractEvent{ActorName: e.ActorName, Action: api.ContractEventAction(e.Action), Note: e.Note, CreatedAt: e.CreatedAt}
	}
	return web.WriteJSON(w, http.StatusOK, out)
}

func toContract(c contract.Contract, user auth.User) api.Contract {
	actions := []api.ActionName{}
	for _, action := range c.Actions(user) {
		actions = append(actions, api.ActionName(action))
	}
	return api.Contract{
		Id:           c.ID,
		No:           c.No,
		RequestNo:    c.RequestNo,
		Title:        c.Title,
		Quantity:     c.Quantity,
		Unit:         c.Unit,
		Amount:       c.Amount,
		SupplierName: c.SupplierName,
		BuyerName:    c.BuyerName,
		Status:       api.ContractStatus(c.Status),
		Version:      c.Version,
		Actions:      actions,
		UpdatedAt:    c.UpdatedAt,
	}
}
