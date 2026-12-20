package productidentity

import "testing"

func listing(name, brand, category string) Identity {
	return Make(map[string]any{"name": name, "brand": brand, "category": category})
}

func TestOfferFamilyShortcutRejectsDifferentVariants(t *testing.T) {
	cases := []struct {
		name             string
		expected, actual string
		brand, category  string
	}{
		{"voltage", "Geladeira Brastemp Frost Free Duplex 375 Litros Inox BRM45 127V", "Geladeira Brastemp Frost Free Duplex 375 Litros Inox BRM45 220V", "Brastemp", "geladeiras"},
		{"storage", "Notebook Dell Inspiron 15 Core i5 8GB 256GB SSD", "Notebook Dell Inspiron 15 Core i5 8GB 512GB SSD", "Dell", "notebooks"},
		{"size", "Apple Watch Series 9 GPS 41mm Meia-noite", "Apple Watch Series 9 GPS 45mm Meia-noite", "Apple", "smartwatches"},
		{"btu", "Ar Condicionado Split Inverter LG Dual 12000 BTUs Frio", "Ar Condicionado Split Inverter LG Dual 9000 BTUs Frio", "LG", "ar-condicionado"},
		{"iphone storage", "iPhone 15 128GB Preto", "Apple iPhone 15 256GB Preto", "Apple", "celulares"},
		{"edition", "Samsung Galaxy S24 128GB Preto", "Samsung Galaxy S24 FE 128GB Preto", "Samsung", "celulares"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if _, _, family := OfferIdentities(listing(c.expected, c.brand, c.category), listing(c.actual, c.brand, c.category)); family {
				t.Fatalf("%q must not be accepted as an offer of %q without a full comparison", c.actual, c.expected)
			}
		})
	}
}

func TestOfferFamilyShortcutRejectsAccessoriesAndNonNewUnits(t *testing.T) {
	product := listing("Samsung Galaxy S24 Ultra 256GB Preto", "Samsung", "celulares")
	for _, title := range []string{
		"Kit Capa + Película Samsung Galaxy S24 Ultra",
		"Capinha Silicone Samsung Galaxy S24 Ultra",
		"Samsung Galaxy S24 Ultra 256GB Preto Vitrine",
	} {
		if _, _, family := OfferIdentities(product, listing(title, "Samsung", "celulares")); family {
			t.Fatalf("%q must not be accepted as the phone", title)
		}
	}
}

func TestOfferFamilyShortcutKeepsSameVariantAndGroupedColours(t *testing.T) {
	cases := [][4]string{
		{"iPhone 15 128GB Preto", "Apple iPhone 15 128GB Azul", "Apple", "celulares"},
		{"Geladeira Brastemp Frost Free Duplex 375 Litros Inox BRM45 127V", "Geladeira Brastemp Frost Free Duplex 375 Litros Inox BRM45 127V", "Brastemp", "geladeiras"},
		{"Notebook Dell Inspiron 15 Core i5 8GB 256GB SSD", "Notebook Dell Inspiron 15 Core i5 8GB 256GB SSD Prata", "Dell", "notebooks"},
	}
	for _, c := range cases {
		if _, _, family := OfferIdentities(listing(c[0], c[2], c[3]), listing(c[1], c[2], c[3])); !family {
			t.Fatalf("same variant %q must keep the family shortcut for %q", c[1], c[0])
		}
	}
}

func TestOfferFamilyShortcutRejectsDifferentGTIN(t *testing.T) {
	expected := Make(map[string]any{"name": "Fone JBL Tune 520BT Preto", "brand": "JBL", "category": "fones-de-ouvido", "gtin": "7891234567895"})
	actual := Make(map[string]any{"name": "Fone JBL Tune 520BT Preto", "brand": "JBL", "category": "fones-de-ouvido", "gtin": "6925281974571"})
	if len(expected.GTINs) == 0 || len(actual.GTINs) == 0 {
		t.Skip("test GTINs not recognised as valid")
	}
	if _, _, family := OfferIdentities(expected, actual); family {
		t.Fatal("different GTINs must not use the family shortcut")
	}
}

func TestBrandAndPowerAreNotAModel(t *testing.T) {
	for _, c := range [][3]string{
		{"Ar Condicionado Portátil Springer Midea 12.000 Btus Frio Cor Branco", "Midea", "ar-condicionado"},
		{"Notebook Dell 15 Intel Core 5 8GB", "Dell", "notebooks"},
		{"Notebook Acer AMD Ryzen 7 16GB", "Acer", "notebooks"},
	} {
		if models := listing(c[0], c[1], c[2]).Models; len(models) > 0 {
			t.Fatalf("%q must not yield models, got %v", c[0], models)
		}
	}
	if models := listing("Drone DJI Air 3", "DJI", "cameras-e-drones").Models; !contains(models, "air3") {
		t.Fatalf("named lines must remain models, got %v", models)
	}
}
