// Package postgresadapter implementa la persistencia de métodos con sqlc.
//
// Traduce entre los tipos generados y los del dominio. Toda la lógica vive en
// la capa de aplicación; aquí solo hay conversión y acceso a datos.
package postgresadapter

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/metrocal/platform/apps/api/internal/platform/postgres"

	"github.com/metrocal/platform/apps/api/internal/modules/methods/domain"
	"github.com/metrocal/platform/apps/api/internal/platform/postgres/db"
)

// Repository implementa domain.Repository sobre PostgreSQL.
type Repository struct {
	pool *pgxpool.Pool
}

// q devuelve las consultas ligadas a la transaccion del contexto, si existe.
func (r *Repository) q(ctx context.Context) *db.Queries {
	return postgres.Querier(ctx, r.pool)
}

// InTransaction ejecuta `fn` con mutaciones y auditoria atomicas.
func (r *Repository) InTransaction(ctx context.Context, fn func(ctx context.Context) error) error {
	return postgres.WithinTransaction(ctx, r.pool, fn)
}

// NewRepository construye el adaptador.
func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

// --- conversiones ----------------------------------------------------------

func uuid(value string) (pgtype.UUID, error) {
	var id pgtype.UUID
	if err := id.Scan(value); err != nil {
		return id, fmt.Errorf("identificador inválido %q: %w", value, err)
	}
	return id, nil
}

func uuidString(id pgtype.UUID) string {
	if !id.Valid {
		return ""
	}
	raw, err := id.Value()
	if err != nil {
		return ""
	}
	text, _ := raw.(string)
	return text
}

func timestamp(value pgtype.Timestamptz) time.Time {
	if !value.Valid {
		return time.Time{}
	}
	return value.Time
}

func optionalTimestamp(value pgtype.Timestamptz) *time.Time {
	if !value.Valid {
		return nil
	}
	moment := value.Time
	return &moment
}

func text(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func optional(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

// translate convierte un error de pgx en un error del dominio.
func translate(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.ErrNotFound
	}
	return err
}

func toMethod(row db.MetrocalCalibrationMethod) domain.Method {
	return domain.Method{
		ID:          uuidString(row.ID),
		Code:        row.Code,
		Name:        row.Name,
		Description: row.Description,
		CreatedAt:   timestamp(row.CreatedAt),
		UpdatedAt:   timestamp(row.UpdatedAt),
	}
}

func toVersion(row db.MetrocalMethodVersion) domain.Version {
	policy := map[string]any{}
	if len(row.NumericPolicy) > 0 {
		_ = json.Unmarshal(row.NumericPolicy, &policy)
	}
	return domain.Version{
		ID:            uuidString(row.ID),
		MethodID:      uuidString(row.MethodID),
		Label:         row.Label,
		Status:        domain.VersionStatus(row.Status),
		NumericPolicy: policy,
		Notes:         row.Notes,
		RowVersion:    row.RowVersion,
		ApprovedBy:    row.ApprovedBy,
		ApprovedAt:    optionalTimestamp(row.ApprovedAt),
		CreatedAt:     timestamp(row.CreatedAt),
		UpdatedAt:     timestamp(row.UpdatedAt),
	}
}

func toVariable(row db.MetrocalMethodVariable) domain.Variable {
	variable := domain.Variable{
		Key:             row.Key,
		TechnicalID:     text(row.TechnicalID),
		Role:            domain.VariableRole(row.Role),
		DataType:        domain.DataType(row.DataType),
		Unit:            text(row.Unit),
		Formula:         text(row.Formula),
		Required:        row.Required,
		PendingApproval: row.PendingApproval,
		Description:     row.Description,
		DisplayOrder:    row.DisplayOrder,
		BlockName:       row.BlockName,
	}
	if len(row.ConstantValue) > 0 {
		var value any
		if err := json.Unmarshal(row.ConstantValue, &value); err == nil {
			variable.ConstantValue = value
		}
	}
	if row.ProvenanceSheet != nil || row.ProvenanceCell != nil {
		variable.Provenance = &domain.Provenance{
			Sheet: text(row.ProvenanceSheet),
			Cell:  text(row.ProvenanceCell),
			Note:  text(row.ProvenanceNote),
		}
	}
	return variable
}

// --- métodos y versiones ---------------------------------------------------

// ListMethods devuelve todos los métodos registrados.
func (r *Repository) ListMethods(ctx context.Context) ([]domain.Method, error) {
	rows, err := r.q(ctx).ListMethods(ctx)
	if err != nil {
		return nil, translate(err)
	}
	methods := make([]domain.Method, 0, len(rows))
	for _, row := range rows {
		methods = append(methods, toMethod(row))
	}
	return methods, nil
}

// GetMethodByCode busca un método por su código.
func (r *Repository) GetMethodByCode(ctx context.Context, code string) (domain.Method, error) {
	row, err := r.q(ctx).GetMethodByCode(ctx, code)
	if err != nil {
		return domain.Method{}, translate(err)
	}
	return toMethod(row), nil
}

// CreateMethod registra un método nuevo.
func (r *Repository) CreateMethod(ctx context.Context, code, name, description string) (domain.Method, error) {
	row, err := r.q(ctx).CreateMethod(ctx, db.CreateMethodParams{
		Code: code, Name: name, Description: description,
	})
	if err != nil {
		return domain.Method{}, translate(err)
	}
	return toMethod(row), nil
}

// ListVersions devuelve las versiones de un método.
func (r *Repository) ListVersions(ctx context.Context, methodID string) ([]domain.Version, error) {
	id, err := uuid(methodID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListVersionsByMethod(ctx, id)
	if err != nil {
		return nil, translate(err)
	}
	versions := make([]domain.Version, 0, len(rows))
	for _, row := range rows {
		versions = append(versions, toVersion(row))
	}
	return versions, nil
}

// GetVersion devuelve una versión concreta.
func (r *Repository) GetVersion(ctx context.Context, versionID string) (domain.Version, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.Version{}, err
	}
	row, err := r.q(ctx).GetVersion(ctx, id)
	if err != nil {
		return domain.Version{}, translate(err)
	}
	return toVersion(row), nil
}

// CreateVersion crea una versión en borrador.
func (r *Repository) CreateVersion(
	ctx context.Context, methodID, label string, policy map[string]any, notes string,
) (domain.Version, error) {
	id, err := uuid(methodID)
	if err != nil {
		return domain.Version{}, err
	}
	encoded, err := json.Marshal(policy)
	if err != nil {
		return domain.Version{}, fmt.Errorf("política numérica inválida: %w", err)
	}
	row, err := r.q(ctx).CreateVersion(ctx, db.CreateVersionParams{
		MethodID: id, Label: label, NumericPolicy: encoded, Notes: notes,
	})
	if err != nil {
		return domain.Version{}, translate(err)
	}
	return toVersion(row), nil
}

// SetVersionStatus avanza el estado de una versión con control optimista.
func (r *Repository) SetVersionStatus(
	ctx context.Context, versionID string, status domain.VersionStatus, actor string, expected int32,
) (domain.Version, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.Version{}, err
	}
	params := db.UpdateVersionStatusParams{
		ID:                 id,
		Status:             db.MetrocalVersionStatus(status),
		ExpectedRowVersion: expected,
	}
	// La restricción de la base exige quién y cuándo al aprobar.
	if status == domain.StatusApproved || status == domain.StatusCurrent || status == domain.StatusRetired {
		params.ApprovedBy = optional(actor)
		params.ApprovedAt = pgtype.Timestamptz{Time: time.Now(), Valid: true}
	}
	row, err := r.q(ctx).UpdateVersionStatus(ctx, params)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Version{}, domain.ErrConflict
	}
	if err != nil {
		return domain.Version{}, translate(err)
	}
	return toVersion(row), nil
}

// --- variables -------------------------------------------------------------

// ListVariables devuelve las variables de una versión.
func (r *Repository) ListVariables(ctx context.Context, versionID string) ([]domain.Variable, error) {
	id, err := uuid(versionID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListVariables(ctx, id)
	if err != nil {
		return nil, translate(err)
	}
	variables := make([]domain.Variable, 0, len(rows))
	for _, row := range rows {
		variables = append(variables, toVariable(row))
	}
	return variables, nil
}

// UpsertVariable crea o actualiza una variable.
func (r *Repository) UpsertVariable(
	ctx context.Context, versionID string, variable domain.Variable,
) (domain.Variable, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.Variable{}, err
	}
	params := db.UpsertVariableParams{
		VersionID:       id,
		Key:             variable.Key,
		TechnicalID:     optional(variable.TechnicalID),
		Role:            db.MetrocalVariableRole(variable.Role),
		DataType:        db.MetrocalDataType(variable.DataType),
		Unit:            optional(variable.Unit),
		Formula:         optional(variable.Formula),
		Required:        variable.Required,
		PendingApproval: variable.PendingApproval,
		Description:     variable.Description,
		DisplayOrder:    variable.DisplayOrder,
		BlockName:       variable.BlockName,
	}
	if variable.ConstantValue != nil {
		encoded, err := json.Marshal(variable.ConstantValue)
		if err != nil {
			return domain.Variable{}, fmt.Errorf("valor constante inválido: %w", err)
		}
		params.ConstantValue = encoded
	}
	if variable.Provenance != nil {
		params.ProvenanceSheet = optional(variable.Provenance.Sheet)
		params.ProvenanceCell = optional(variable.Provenance.Cell)
		params.ProvenanceNote = optional(variable.Provenance.Note)
	}
	row, err := r.q(ctx).UpsertVariable(ctx, params)
	if err != nil {
		return domain.Variable{}, translate(err)
	}
	return toVariable(row), nil
}

// UpsertCertificateProfile guarda un perfil de certificado de la versión.
func (r *Repository) UpsertCertificateProfile(
	ctx context.Context, versionID string, profile domain.CertificateProfile,
) (domain.CertificateProfile, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.CertificateProfile{}, err
	}
	blocks, err := json.Marshal(profile.Blocks)
	if err != nil {
		return domain.CertificateProfile{}, fmt.Errorf("bloques del perfil no serializables: %w", err)
	}
	row, err := r.q(ctx).UpsertCertificateProfile(ctx, db.UpsertCertificateProfileParams{
		VersionID: id,
		Name:      profile.Name,
		Title:     profile.Title,
		Blocks:    blocks,
	})
	if err != nil {
		return domain.CertificateProfile{}, translate(err)
	}
	return toCertificateProfile(row)
}

// ListCertificateProfiles enumera los perfiles de la versión.
func (r *Repository) ListCertificateProfiles(
	ctx context.Context, versionID string,
) ([]domain.CertificateProfile, error) {
	id, err := uuid(versionID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListCertificateProfiles(ctx, id)
	if err != nil {
		return nil, translate(err)
	}
	profiles := make([]domain.CertificateProfile, 0, len(rows))
	for _, row := range rows {
		profile, err := toCertificateProfile(row)
		if err != nil {
			return nil, err
		}
		profiles = append(profiles, profile)
	}
	return profiles, nil
}

// GetCertificateProfile devuelve un perfil por nombre.
func (r *Repository) GetCertificateProfile(
	ctx context.Context, versionID, name string,
) (domain.CertificateProfile, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.CertificateProfile{}, err
	}
	row, err := r.q(ctx).GetCertificateProfile(ctx, db.GetCertificateProfileParams{
		VersionID: id,
		Name:      name,
	})
	if err != nil {
		return domain.CertificateProfile{}, translate(err)
	}
	return toCertificateProfile(row)
}

func toCertificateProfile(row db.MetrocalCertificateProfile) (domain.CertificateProfile, error) {
	profile := domain.CertificateProfile{
		ID:        uuidString(row.ID),
		VersionID: uuidString(row.VersionID),
		Name:      row.Name,
		Title:     row.Title,
	}
	if err := json.Unmarshal(row.Blocks, &profile.Blocks); err != nil {
		return domain.CertificateProfile{}, fmt.Errorf("bloques de perfil ilegibles: %w", err)
	}
	return profile, nil
}

// DeleteBlock elimina un bloque de una versión en borrador.
func (r *Repository) DeleteBlock(ctx context.Context, versionID, name string) error {
	id, err := uuid(versionID)
	if err != nil {
		return err
	}
	return translate(r.q(ctx).DeleteBlock(ctx, db.DeleteBlockParams{VersionID: id, Name: name}))
}

// DeleteVariable elimina una variable de una versión.
//
// El bloque forma parte de la identidad: columnas homónimas de bloques
// distintos son variables distintas.
func (r *Repository) DeleteVariable(ctx context.Context, versionID, blockName, key string) error {
	id, err := uuid(versionID)
	if err != nil {
		return err
	}
	return translate(r.q(ctx).DeleteVariable(ctx, db.DeleteVariableParams{VersionID: id, BlockName: blockName, Key: key}))
}

// --- tablas de referencia --------------------------------------------------

// ListReferenceTables devuelve las tablas de una versión.
func (r *Repository) ListReferenceTables(ctx context.Context, versionID string) ([]domain.ReferenceTable, error) {
	id, err := uuid(versionID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListReferenceTables(ctx, id)
	if err != nil {
		return nil, translate(err)
	}
	tables := make([]domain.ReferenceTable, 0, len(rows))
	for _, row := range rows {
		table := domain.ReferenceTable{
			Name:         row.Name,
			TableVersion: row.TableVersion,
			Provenance:   text(row.Provenance),
		}
		_ = json.Unmarshal(row.Columns, &table.Columns)
		_ = json.Unmarshal(row.Rows, &table.Rows)
		tables = append(tables, table)
	}
	return tables, nil
}

// UpsertReferenceTable crea o reemplaza una tabla de referencia.
func (r *Repository) UpsertReferenceTable(
	ctx context.Context, versionID string, table domain.ReferenceTable,
) (domain.ReferenceTable, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.ReferenceTable{}, err
	}
	columns, err := json.Marshal(table.Columns)
	if err != nil {
		return domain.ReferenceTable{}, fmt.Errorf("columnas inválidas: %w", err)
	}
	rows, err := json.Marshal(table.Rows)
	if err != nil {
		return domain.ReferenceTable{}, fmt.Errorf("filas inválidas: %w", err)
	}
	if _, err := r.q(ctx).UpsertReferenceTable(ctx, db.UpsertReferenceTableParams{
		VersionID:    id,
		Name:         table.Name,
		TableVersion: table.TableVersion,
		Columns:      columns,
		Rows:         rows,
		Provenance:   optional(table.Provenance),
	}); err != nil {
		return domain.ReferenceTable{}, translate(err)
	}
	return table, nil
}

// --- formularios -----------------------------------------------------------

// ListSections devuelve las secciones con sus campos.
func (r *Repository) ListSections(ctx context.Context, versionID string) ([]domain.FormSection, error) {
	id, err := uuid(versionID)
	if err != nil {
		return nil, err
	}
	sectionRows, err := r.q(ctx).ListFormSections(ctx, id)
	if err != nil {
		return nil, translate(err)
	}
	fieldRows, err := r.q(ctx).ListFormFieldsByVersion(ctx, id)
	if err != nil {
		return nil, translate(err)
	}

	bySection := map[string][]domain.FormField{}
	for _, row := range fieldRows {
		field := domain.FormField{
			ID:           uuidString(row.ID),
			SectionID:    uuidString(row.SectionID),
			VariableKey:  row.VariableKey,
			Label:        row.Label,
			HelpText:     row.HelpText,
			Control:      row.Control,
			Unit:         text(row.Unit),
			Required:     row.Required,
			DisplayOrder: row.DisplayOrder,
			Config:       map[string]any{},
		}
		_ = json.Unmarshal(row.Config, &field.Config)
		bySection[field.SectionID] = append(bySection[field.SectionID], field)
	}

	sections := make([]domain.FormSection, 0, len(sectionRows))
	for _, row := range sectionRows {
		sectionID := uuidString(row.ID)
		sections = append(sections, domain.FormSection{
			ID:           sectionID,
			Key:          row.Key,
			Title:        row.Title,
			Description:  row.Description,
			Repeatable:   row.Repeatable,
			MinRows:      row.MinRows,
			MaxRows:      row.MaxRows,
			DisplayOrder: row.DisplayOrder,
			Fields:       bySection[sectionID],
		})
	}
	return sections, nil
}

// UpsertSection crea o reemplaza una sección con todos sus campos.
func (r *Repository) UpsertSection(
	ctx context.Context, versionID string, section domain.FormSection,
) (domain.FormSection, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.FormSection{}, err
	}
	row, err := r.q(ctx).UpsertFormSection(ctx, db.UpsertFormSectionParams{
		VersionID:    id,
		Key:          section.Key,
		Title:        section.Title,
		Description:  section.Description,
		Repeatable:   section.Repeatable,
		MinRows:      section.MinRows,
		MaxRows:      section.MaxRows,
		DisplayOrder: section.DisplayOrder,
	})
	if err != nil {
		return domain.FormSection{}, translate(err)
	}

	// Los campos se reemplazan por completo: así la sección guardada refleja
	// exactamente lo que el configurador envió.
	if err := r.q(ctx).DeleteFormFieldsBySection(ctx, row.ID); err != nil {
		return domain.FormSection{}, translate(err)
	}
	stored := make([]domain.FormField, 0, len(section.Fields))
	for index, field := range section.Fields {
		config, err := json.Marshal(field.Config)
		if err != nil {
			return domain.FormSection{}, fmt.Errorf("configuración de campo inválida: %w", err)
		}
		created, err := r.q(ctx).CreateFormField(ctx, db.CreateFormFieldParams{
			SectionID:    row.ID,
			VariableKey:  field.VariableKey,
			Label:        field.Label,
			HelpText:     field.HelpText,
			Control:      field.Control,
			Unit:         optional(field.Unit),
			Required:     field.Required,
			DisplayOrder: int32(index),
			Config:       config,
		})
		if err != nil {
			return domain.FormSection{}, translate(err)
		}
		field.ID = uuidString(created.ID)
		field.SectionID = uuidString(created.SectionID)
		stored = append(stored, field)
	}

	section.ID = uuidString(row.ID)
	section.Fields = stored
	return section, nil
}

// --- bloques repetibles ------------------------------------------------------

// ListBlocks devuelve los bloques de una versión.
func (r *Repository) ListBlocks(ctx context.Context, versionID string) ([]domain.Block, error) {
	id, err := uuid(versionID)
	if err != nil {
		return nil, err
	}
	rows, err := r.q(ctx).ListBlocks(ctx, id)
	if err != nil {
		return nil, translate(err)
	}
	blocks := make([]domain.Block, 0, len(rows))
	for _, row := range rows {
		block := domain.Block{
			Name:         row.Name,
			MinRows:      row.MinRows,
			Description:  row.Description,
			DisplayOrder: row.DisplayOrder,
		}
		if row.MaxRows != nil {
			block.MaxRows = row.MaxRows
		}
		blocks = append(blocks, block)
	}
	return blocks, nil
}

// UpsertBlock crea o actualiza un bloque.
func (r *Repository) UpsertBlock(
	ctx context.Context, versionID string, block domain.Block,
) (domain.Block, error) {
	id, err := uuid(versionID)
	if err != nil {
		return domain.Block{}, err
	}
	row, err := r.q(ctx).UpsertBlock(ctx, db.UpsertBlockParams{
		VersionID:    id,
		Name:         block.Name,
		MinRows:      block.MinRows,
		MaxRows:      block.MaxRows,
		Description:  block.Description,
		DisplayOrder: block.DisplayOrder,
	})
	if err != nil {
		return domain.Block{}, translate(err)
	}
	stored := domain.Block{
		Name:         row.Name,
		MinRows:      row.MinRows,
		Description:  row.Description,
		DisplayOrder: row.DisplayOrder,
	}
	if row.MaxRows != nil {
		stored.MaxRows = row.MaxRows
	}
	return stored, nil
}
