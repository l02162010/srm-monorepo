// Package contract 是合約的簽核流程與儲存。
package contract

import "srm/go-kit/auth"

const (
	Draft     = "draft"
	Reviewing = "reviewing"
	Signing   = "signing"
	Active    = "active"
)

type step struct {
	from, action, role, to string
}

// 草稿由採購送審，主管核准後才交給供應商簽署；任何退回都回到草稿重新送審。
var flow = []step{
	{Draft, "submit", "buyer", Reviewing},
	{Reviewing, "approve", "manager", Signing},
	{Reviewing, "return", "manager", Draft},
	{Signing, "sign", "supplier", Active},
	{Signing, "return", "supplier", Draft},
}

// Visible 供應商只看得到自己的、而且已經核准的合約。
func (c Contract) Visible(user auth.User) bool {
	if !user.IsSupplier() {
		return true
	}
	return c.SupplierID == user.ID && (c.Status == Signing || c.Status == Active)
}

func (c Contract) CanEdit(user auth.User) bool { return user.IsBuyer() && c.Status == Draft }

func (c Contract) Actions(user auth.User) []string {
	actions := []string{}
	if !c.Visible(user) {
		return actions
	}
	for _, s := range flow {
		if s.from == c.Status && s.role == user.Role {
			actions = append(actions, s.action)
		}
	}
	return actions
}

func (c Contract) next(user auth.User, action string) (string, bool) {
	if !c.Visible(user) {
		return "", false
	}
	for _, s := range flow {
		if s.from == c.Status && s.role == user.Role && s.action == action {
			return s.to, true
		}
	}
	return "", false
}
