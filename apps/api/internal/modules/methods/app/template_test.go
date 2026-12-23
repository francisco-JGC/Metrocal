package app

import (
	"testing"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
)

// La extracción declara como entradas exactamente lo que las fórmulas
// seleccionadas mencionan y no viaja con la plantilla — ni más ni menos.
func TestExternalInputs(t *testing.T) {
	all := []domain.Variable{
		{Key: "temperatura", Role: domain.RoleInput, DataType: "number", Unit: "°C"},
		{Key: "presion", Role: domain.RoleInput, DataType: "number", Unit: "hPa"},
		{Key: "densidad_aire", Role: domain.RoleIntermediate, Formula: "presion / temperatura"},
		{Key: "masa_conv", BlockName: "linealidad", Role: domain.RoleIntermediate,
			Formula: "indicacion * densidad_aire"},
		{Key: "indicacion", BlockName: "linealidad", Role: domain.RoleInput, DataType: "number"},
		{Key: "sigma", BlockName: "repetibilidad", Role: domain.RoleIntermediate,
			Formula: "linealidad__masa_conv * 2"},
		{Key: "ajeno", Role: domain.RoleInput, DataType: "number"},
	}
	byRef := func(block, key string) domain.Variable {
		for _, variable := range all {
			if variable.BlockName == block && variable.Key == key {
				return variable
			}
		}
		t.Fatalf("variable %s/%s no existe en el caso", block, key)
		return domain.Variable{}
	}

	// Selección: solo el bloque repetibilidad. Menciona linealidad__masa_conv
	// (externa, calificada); nada más.
	selected := map[VariableRef]bool{{BlockName: "repetibilidad", Key: "sigma"}: true}
	inputs := externalInputs(all, []domain.Variable{byRef("repetibilidad", "sigma")}, selected)
	if len(inputs) != 1 {
		t.Fatalf("se esperaba 1 entrada, hay %d: %+v", len(inputs), inputs)
	}
	if inputs[0].Key != "masa_conv" || inputs[0].BlockName != "linealidad" {
		t.Fatalf("entrada inesperada: %+v", inputs[0])
	}

	// Selección: densidad_aire. Menciona dos escalares sin calificar.
	selected = map[VariableRef]bool{{Key: "densidad_aire"}: true}
	inputs = externalInputs(all, []domain.Variable{byRef("", "densidad_aire")}, selected)
	if len(inputs) != 2 {
		t.Fatalf("se esperaban 2 entradas, hay %d: %+v", len(inputs), inputs)
	}
	if inputs[0].Key != "presion" || inputs[1].Key != "temperatura" {
		t.Fatalf("entradas inesperadas (orden estable esperado): %+v", inputs)
	}
	if inputs[1].Unit != "°C" {
		t.Fatalf("la entrada debe conservar la unidad de origen: %+v", inputs[1])
	}

	// Selección completa de la cadena: no queda ninguna dependencia externa.
	selected = map[VariableRef]bool{
		{Key: "temperatura"}: true, {Key: "presion"}: true, {Key: "densidad_aire"}: true,
	}
	inputs = externalInputs(all, []domain.Variable{
		byRef("", "temperatura"), byRef("", "presion"), byRef("", "densidad_aire"),
	}, selected)
	if len(inputs) != 0 {
		t.Fatalf("no debía haber entradas externas: %+v", inputs)
	}

	// Una mención parcial (prefijo de identificador) no cuenta como dependencia.
	withPrefix := append([]domain.Variable{}, all...)
	withPrefix = append(withPrefix, domain.Variable{
		Key: "resultado", Role: domain.RoleResult, Formula: "temperatura_media + 1",
	}, domain.Variable{Key: "temperatura_media", Role: domain.RoleInput, DataType: "number"})
	selected = map[VariableRef]bool{{Key: "resultado"}: true}
	inputs = externalInputs(withPrefix, []domain.Variable{
		{Key: "resultado", Formula: "temperatura_media + 1"},
	}, selected)
	if len(inputs) != 1 || inputs[0].Key != "temperatura_media" {
		t.Fatalf("debía depender solo de temperatura_media: %+v", inputs)
	}
}

// El nombre de una plantilla sigue el alfabeto de los códigos, en minúsculas.
func TestValidateTemplateName(t *testing.T) {
	valid := []string{"densidad-del-aire", "ambiente", "k-por-tabla-2"}
	for _, name := range valid {
		if err := domain.ValidateTemplateName(name); err != nil {
			t.Fatalf("%q debía ser válido: %v", name, err)
		}
	}
	invalid := []string{"", "A", "Mayusculas", "con espacio", "-empieza-mal", "tildeñ"}
	for _, name := range invalid {
		if err := domain.ValidateTemplateName(name); err == nil {
			t.Fatalf("%q debía rechazarse", name)
		}
	}
}
