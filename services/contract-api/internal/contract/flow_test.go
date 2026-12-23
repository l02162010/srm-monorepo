package contract

import (
	"slices"
	"testing"

	"srm/go-kit/auth"
)

var (
	buyer    = auth.User{ID: "b", Role: "buyer"}
	manager  = auth.User{ID: "m", Role: "manager"}
	supplier = auth.User{ID: "s", Role: "supplier"}
	other    = auth.User{ID: "o", Role: "supplier"}
)

func TestActions(t *testing.T) {
	tests := []struct {
		name   string
		status string
		user   auth.User
		want   []string
	}{
		{"草稿由採購送審", Draft, buyer, []string{"submit"}},
		{"草稿主管不能動", Draft, manager, []string{}},
		{"採購不能核准自己送的合約", Reviewing, buyer, []string{}},
		{"主管可核准或退回", Reviewing, manager, []string{"approve", "return"}},
		{"核准前供應商不能簽", Reviewing, supplier, []string{}},
		{"供應商可簽署或退回", Signing, supplier, []string{"sign", "return"}},
		{"別家供應商不能簽", Signing, other, []string{}},
		{"生效後不能再變動", Active, supplier, []string{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Contract{Status: tt.status, SupplierID: "s"}.Actions(tt.user)
			if !slices.Equal(got, tt.want) {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
		})
	}
}

func TestVisible(t *testing.T) {
	for status, want := range map[string]bool{Draft: false, Reviewing: false, Signing: true, Active: true} {
		if got := (Contract{Status: status, SupplierID: "s"}).Visible(supplier); got != want {
			t.Errorf("%s: got %v, want %v", status, got, want)
		}
	}
	if (Contract{Status: Active, SupplierID: "s"}).Visible(other) {
		t.Error("別家供應商不該看得到")
	}
}
