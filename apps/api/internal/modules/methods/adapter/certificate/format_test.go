package certificate

import "testing"

// El certificado imprime con coma decimal y espacio fino de millares, con los
// decimales de la resolución d. Es formato de presentación, nunca de cálculo.
func TestFormatSI(t *testing.T) {
	cases := []struct {
		value    float64
		decimals int
		want     string
	}{
		{0.020019, 6, "0,020019"},
		{32000, 0, "32" + thinSpace + "000"},
		{1234567.5, 1, "1" + thinSpace + "234" + thinSpace + "567,5"},
		{-0.5, 1, "-0,5"},
		{0, 2, "0,00"},
		// El «-0» del redondeo no se imprime con signo.
		{-0.0001, 2, "0,00"},
	}
	for _, tc := range cases {
		if got := formatSI(tc.value, tc.decimals); got != tc.want {
			t.Fatalf("formatSI(%v, %d) = %q, se esperaba %q", tc.value, tc.decimals, got, tc.want)
		}
	}
}

// La incertidumbre se expresa en cifras significativas: entera desde 10,
// un decimal entre 1 y 10, dos cifras significativas por debajo de 1.
func TestUncertaintyDecimals(t *testing.T) {
	cases := []struct {
		value float64
		want  int
	}{
		{25.3, 0},
		{10, 0},
		{2.34, 1},
		{1, 1},
		{0.52, 2},
		{0.052, 3},
		{0.00023, 5},
		{0, 1},
	}
	for _, tc := range cases {
		if got := uncertaintyDecimals(tc.value); got != tc.want {
			t.Fatalf("uncertaintyDecimals(%v) = %d, se esperaba %d", tc.value, got, tc.want)
		}
	}
}

// La incertidumbre reportada nunca es menor que la CMC del punto (regla del
// sistema de producción, pendiente de ratificación por Metrocal). El valor
// calculado queda intacto en la ejecución: esto es solo presentación.
func TestReportedUncertainty(t *testing.T) {
	if value, ok := reportedUncertainty(0.002, true, 0.005, true); !ok || value != 0.005 {
		t.Fatalf("CMC mayor debe mandar: %v %v", value, ok)
	}
	if value, ok := reportedUncertainty(0.008, true, 0.005, true); !ok || value != 0.008 {
		t.Fatalf("U mayor debe mandar: %v %v", value, ok)
	}
	if value, ok := reportedUncertainty(0.008, true, 0, false); !ok || value != 0.008 {
		t.Fatalf("sin CMC se reporta U: %v %v", value, ok)
	}
	if _, ok := reportedUncertainty(0, false, 0, false); ok {
		t.Fatal("sin valores no hay incertidumbre reportada")
	}
}

// La regla decim: tantos decimales como tenga la resolución d.
func TestResolutionDecimalsOf(t *testing.T) {
	cases := []struct {
		resolution float64
		want       int32
	}{{0.1, 1}, {0.01, 2}, {0.001, 3}, {1, 0}, {5, 0}, {0.5, 1}}
	for _, tc := range cases {
		if got := resolutionDecimalsOf(tc.resolution); got != tc.want {
			t.Fatalf("resolutionDecimalsOf(%v) = %d, se esperaba %d", tc.resolution, got, tc.want)
		}
	}
}
