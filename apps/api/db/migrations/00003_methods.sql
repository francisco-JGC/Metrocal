-- +goose Up
-- +goose StatementBegin

-- Configuracion versionada de los metodos de calibracion.
--
-- Un metodo es **datos**, no codigo: el motor recibe esta configuracion y la
-- ejecuta. Anadir o cambiar un metodo no exige compilar nada.

CREATE TYPE metrocal.version_status AS ENUM (
    'draft',
    'in_validation',
    'in_review',
    'approved',
    'current',
    'retired'
);

CREATE TYPE metrocal.variable_role AS ENUM (
    'input',
    'constant',
    'intermediate',
    'result'
);

CREATE TYPE metrocal.data_type AS ENUM (
    'number',
    'text',
    'boolean',
    'number_array'
);

CREATE TABLE metrocal.calibration_method (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code        text NOT NULL UNIQUE,
    name        text NOT NULL,
    description text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT calibration_method_code_format CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{2,31}$')
);

CREATE TRIGGER calibration_method_touch
    BEFORE UPDATE ON metrocal.calibration_method
    FOR EACH ROW EXECUTE FUNCTION metrocal.set_updated_at();

CREATE TABLE metrocal.method_version (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    method_id     uuid NOT NULL REFERENCES metrocal.calibration_method (id) ON DELETE RESTRICT,
    label         text NOT NULL,
    status        metrocal.version_status NOT NULL DEFAULT 'draft',
    -- Politica numerica de la version, tal como la consume el motor.
    numeric_policy jsonb NOT NULL DEFAULT '{"id":"binary64-sin-redondeo-intermedio-v1"}'::jsonb,
    notes         text NOT NULL DEFAULT '',
    -- Control de concurrencia optimista.
    row_version   integer NOT NULL DEFAULT 1,
    approved_by   text,
    approved_at   timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT method_version_label_unique UNIQUE (method_id, label),
    -- Una version aprobada debe registrar quien y cuando.
    CONSTRAINT method_version_approval_complete CHECK (
        (status IN ('approved', 'current', 'retired'))
        = (approved_by IS NOT NULL AND approved_at IS NOT NULL)
    )
);

-- Solo puede haber una version vigente por metodo.
CREATE UNIQUE INDEX method_version_single_current
    ON metrocal.method_version (method_id)
    WHERE status = 'current';

CREATE INDEX method_version_by_method ON metrocal.method_version (method_id, status);

CREATE TRIGGER method_version_touch
    BEFORE UPDATE ON metrocal.method_version
    FOR EACH ROW EXECUTE FUNCTION metrocal.set_updated_at();

-- Una version aprobada es inmutable desde la aplicacion. Cualquier cambio
-- exige crear una version nueva. El disparador lo impide en la base, no solo
-- en el codigo de Go.
CREATE OR REPLACE FUNCTION metrocal.reject_approved_version_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.status IN ('approved', 'current', 'retired') THEN
        -- Se permite unicamente avanzar de estado, no alterar el contenido.
        IF NEW.label IS DISTINCT FROM OLD.label
           OR NEW.numeric_policy IS DISTINCT FROM OLD.numeric_policy
           OR NEW.method_id IS DISTINCT FROM OLD.method_id THEN
            RAISE EXCEPTION
                'la version % esta aprobada y es inmutable: cree una version nueva',
                OLD.label
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER method_version_immutable
    BEFORE UPDATE ON metrocal.method_version
    FOR EACH ROW EXECUTE FUNCTION metrocal.reject_approved_version_change();

CREATE TABLE metrocal.method_variable (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id    uuid NOT NULL REFERENCES metrocal.method_version (id) ON DELETE CASCADE,
    -- Identificador semantico usado en las formulas.
    key           text NOT NULL,
    -- Identificador tecnico estable cuando el significado no esta confirmado.
    technical_id  text,
    role          metrocal.variable_role NOT NULL,
    data_type     metrocal.data_type NOT NULL DEFAULT 'number',
    unit          text,
    formula       text,
    constant_value jsonb,
    required      boolean NOT NULL DEFAULT true,
    -- La regla no ha sido aprobada: sus resultados son provisionales.
    pending_approval boolean NOT NULL DEFAULT false,
    description   text NOT NULL DEFAULT '',
    -- Procedencia documental. Evidencia, nunca mecanismo de resolucion.
    provenance_sheet text,
    provenance_cell  text,
    provenance_note  text,
    display_order integer NOT NULL DEFAULT 0,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT method_variable_key_unique UNIQUE (version_id, key),
    CONSTRAINT method_variable_key_format CHECK (key ~ '^[A-Za-z_][A-Za-z0-9_]{0,63}$'),
    -- Una entrada no puede tener formula; una derivada debe tenerla.
    CONSTRAINT method_variable_consistent CHECK (
        (role = 'input'    AND formula IS NULL)
     OR (role = 'constant' AND formula IS NULL AND constant_value IS NOT NULL)
     OR (role IN ('intermediate', 'result') AND formula IS NOT NULL)
    )
);

CREATE INDEX method_variable_by_version ON metrocal.method_variable (version_id, display_order);

CREATE TRIGGER method_variable_touch
    BEFORE UPDATE ON metrocal.method_variable
    FOR EACH ROW EXECUTE FUNCTION metrocal.set_updated_at();

CREATE TABLE metrocal.reference_table (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id  uuid NOT NULL REFERENCES metrocal.method_version (id) ON DELETE CASCADE,
    name        text NOT NULL,
    table_version text NOT NULL DEFAULT 'v1',
    -- Columnas: [{"name":"codigo","unit":null,"description":null}, ...]
    columns     jsonb NOT NULL,
    -- Filas: [[{"kind":"text","value":"P-1"}, ...], ...]
    rows        jsonb NOT NULL DEFAULT '[]'::jsonb,
    provenance  text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT reference_table_name_unique UNIQUE (version_id, name)
);

CREATE TRIGGER reference_table_touch
    BEFORE UPDATE ON metrocal.reference_table
    FOR EACH ROW EXECUTE FUNCTION metrocal.set_updated_at();

-- Formularios de captura, generados dinamicamente desde esta configuracion.
CREATE TABLE metrocal.form_section (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id  uuid NOT NULL REFERENCES metrocal.method_version (id) ON DELETE CASCADE,
    key         text NOT NULL,
    title       text NOT NULL,
    description text NOT NULL DEFAULT '',
    -- Tabla de mediciones con filas repetibles.
    repeatable  boolean NOT NULL DEFAULT false,
    min_rows    integer NOT NULL DEFAULT 1,
    max_rows    integer NOT NULL DEFAULT 1,
    display_order integer NOT NULL DEFAULT 0,

    CONSTRAINT form_section_key_unique UNIQUE (version_id, key),
    CONSTRAINT form_section_row_bounds CHECK (min_rows >= 0 AND max_rows >= min_rows)
);

CREATE TABLE metrocal.form_field (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    section_id   uuid NOT NULL REFERENCES metrocal.form_section (id) ON DELETE CASCADE,
    -- Variable del motor a la que alimenta este campo.
    variable_key text NOT NULL,
    label        text NOT NULL,
    help_text    text NOT NULL DEFAULT '',
    control      text NOT NULL DEFAULT 'number',
    unit         text,
    required     boolean NOT NULL DEFAULT true,
    display_order integer NOT NULL DEFAULT 0,
    -- Validaciones y condiciones de visibilidad.
    config       jsonb NOT NULL DEFAULT '{}'::jsonb,

    CONSTRAINT form_field_control_valid CHECK (
        control IN ('number', 'text', 'select', 'date', 'checkbox', 'computed')
    )
);

CREATE INDEX form_field_by_section ON metrocal.form_field (section_id, display_order);

-- Ejecucion: sesiones de calibracion y sus calculos.
CREATE TABLE metrocal.calibration_session (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id      uuid NOT NULL REFERENCES metrocal.method_version (id) ON DELETE RESTRICT,
    reference       text NOT NULL,
    instrument_code text NOT NULL DEFAULT '',
    technician      text NOT NULL DEFAULT '',
    status          text NOT NULL DEFAULT 'draft',
    -- Mediciones capturadas, por clave de variable.
    inputs          jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT calibration_session_status_valid CHECK (
        status IN ('draft', 'captured', 'calculated', 'in_review', 'approved')
    )
);

CREATE INDEX calibration_session_by_version
    ON metrocal.calibration_session (version_id, created_at DESC);

CREATE TRIGGER calibration_session_touch
    BEFORE UPDATE ON metrocal.calibration_session
    FOR EACH ROW EXECUTE FUNCTION metrocal.set_updated_at();

CREATE TABLE metrocal.calculation_run (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id        uuid REFERENCES metrocal.calibration_session (id) ON DELETE CASCADE,
    version_id        uuid NOT NULL REFERENCES metrocal.method_version (id) ON DELETE RESTRICT,
    -- Una ejecucion de laboratorio no pertenece a una calibracion oficial.
    kind              text NOT NULL DEFAULT 'calibration',
    status            text NOT NULL,
    -- Versiones que produjeron el resultado. Sin esto no hay reproducibilidad.
    engine_version    text NOT NULL DEFAULT '',
    core_version      text NOT NULL DEFAULT '',
    functions_version text NOT NULL DEFAULT '',
    inputs            jsonb NOT NULL DEFAULT '{}'::jsonb,
    results           jsonb NOT NULL DEFAULT '{}'::jsonb,
    intermediate      jsonb NOT NULL DEFAULT '{}'::jsonb,
    warnings          jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Variables cuyo valor depende de una regla sin aprobar.
    provisional       jsonb NOT NULL DEFAULT '[]'::jsonb,
    -- Traza completa devuelta por el motor.
    trace             jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_detail      jsonb,
    duration_ms       integer NOT NULL DEFAULT 0,
    created_at        timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT calculation_run_kind_valid CHECK (kind IN ('calibration', 'laboratory')),
    CONSTRAINT calculation_run_status_valid CHECK (status IN ('ok', 'definition_error', 'calculation_error'))
);

CREATE INDEX calculation_run_by_session ON metrocal.calculation_run (session_id, created_at DESC);
CREATE INDEX calculation_run_by_version ON metrocal.calculation_run (version_id, created_at DESC);

-- Una ejecucion registrada no se modifica: es la evidencia del calculo.
CREATE OR REPLACE FUNCTION metrocal.reject_run_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'metrocal.calculation_run es inmutable: la operacion % no esta permitida', TG_OP
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER calculation_run_no_update
    BEFORE UPDATE ON metrocal.calculation_run
    FOR EACH ROW EXECUTE FUNCTION metrocal.reject_run_mutation();

CREATE TABLE metrocal.certificate_draft (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id      uuid NOT NULL REFERENCES metrocal.calculation_run (id) ON DELETE CASCADE,
    profile     text NOT NULL,
    -- Un borrador NUNCA es un certificado oficial.
    official    boolean NOT NULL DEFAULT false,
    pdf_sha256  text,
    pdf_bytes   integer NOT NULL DEFAULT 0,
    storage_key text,
    created_at  timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT certificate_draft_not_official CHECK (official = false)
);

CREATE INDEX certificate_draft_by_run ON metrocal.certificate_draft (run_id, created_at DESC);

COMMENT ON TABLE metrocal.method_version IS
    'Version de un metodo. Aprobada es inmutable: el disparador lo impide.';
COMMENT ON TABLE metrocal.calculation_run IS
    'Evidencia de un calculo. Append-only: no se modifica nunca.';
COMMENT ON CONSTRAINT certificate_draft_not_official ON metrocal.certificate_draft IS
    'Ningun metodo esta aprobado todavia: la plataforma no emite certificados oficiales.';

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS metrocal.certificate_draft;
DROP TRIGGER IF EXISTS calculation_run_no_update ON metrocal.calculation_run;
DROP FUNCTION IF EXISTS metrocal.reject_run_mutation();
DROP TABLE IF EXISTS metrocal.calculation_run;
DROP TABLE IF EXISTS metrocal.calibration_session;
DROP TABLE IF EXISTS metrocal.form_field;
DROP TABLE IF EXISTS metrocal.form_section;
DROP TABLE IF EXISTS metrocal.reference_table;
DROP TABLE IF EXISTS metrocal.method_variable;
DROP TRIGGER IF EXISTS method_version_immutable ON metrocal.method_version;
DROP FUNCTION IF EXISTS metrocal.reject_approved_version_change();
DROP TABLE IF EXISTS metrocal.method_version;
DROP TABLE IF EXISTS metrocal.calibration_method;
DROP TYPE IF EXISTS metrocal.data_type;
DROP TYPE IF EXISTS metrocal.variable_role;
DROP TYPE IF EXISTS metrocal.version_status;
-- +goose StatementEnd
