/**
 * Valida los JSON Schema del contrato y los ejemplos de `examples/`.
 *
 * Se ejecuta en CI: un contrato que no compila, o un ejemplo que no cumple su
 * esquema, detiene la integracion. Los ejemplos son la referencia compartida
 * entre el backend de Go, el motor de Rust y el frontend.
 *
 * Uso: npm run validate --workspace=@metrocal/contracts
 */
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse as parseYaml } from 'yaml';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const schemasDir = join(root, 'schemas');
const examplesDir = join(root, 'examples');
const openapiDir = join(root, 'openapi');

const ajv = new Ajv2020({ strict: true, allErrors: true });
addFormats(ajv);

const schemaFiles = readdirSync(schemasDir).filter((f) => f.endsWith('.schema.json'));
for (const file of schemaFiles) {
  const schema = JSON.parse(readFileSync(join(schemasDir, file), 'utf8'));
  ajv.addSchema(schema);
}

let failures = 0;

for (const file of schemaFiles) {
  const { $id: id } = JSON.parse(readFileSync(join(schemasDir, file), 'utf8'));
  try {
    // Se compila por `$id` para resolver las referencias cruzadas ya registradas.
    ajv.getSchema(id);
    console.log(`esquema ok: ${file}`);
  } catch (error) {
    failures += 1;
    console.error(`esquema invalido: ${file}\n  ${error.message}`);
  }
}

// Cada ejemplo declara el esquema que debe cumplir en `$schemaRef`.
const exampleFiles = readdirSync(examplesDir).filter((f) => f.endsWith('.json'));
for (const file of exampleFiles) {
  const raw = JSON.parse(readFileSync(join(examplesDir, file), 'utf8'));
  const { $schemaRef: schemaRef, ...document } = raw;

  if (!schemaRef) {
    failures += 1;
    console.error(`ejemplo sin "$schemaRef": ${file}`);
    continue;
  }

  const validate = ajv.getSchema(schemaRef);
  if (!validate) {
    failures += 1;
    console.error(`ejemplo ${file}: no existe el esquema ${schemaRef}`);
    continue;
  }

  if (validate(document)) {
    console.log(`ejemplo ok: ${file}`);
  } else {
    failures += 1;
    console.error(`ejemplo invalido: ${file}`);
    for (const error of validate.errors ?? []) {
      console.error(`  ${error.instancePath || '/'} ${error.message}`);
    }
  }
}

// Los documentos OpenAPI deben ser YAML valido, declarar la version y exponer
// al menos una ruta: un contrato vacio no sirve de referencia a nadie.
const openapiFiles = readdirSync(openapiDir).filter((f) => f.endsWith('.yaml'));
for (const file of openapiFiles) {
  try {
    const document = parseYaml(readFileSync(join(openapiDir, file), 'utf8'));
    if (!document?.openapi?.startsWith('3.')) {
      throw new Error('falta la version `openapi: 3.x`');
    }
    if (!document.paths || Object.keys(document.paths).length === 0) {
      throw new Error('no declara ninguna ruta');
    }
    console.log(`openapi ok: ${file} (${Object.keys(document.paths).length} rutas)`);
  } catch (error) {
    failures += 1;
    console.error(`openapi invalido: ${file}\n  ${error.message}`);
  }
}

if (failures > 0) {
  console.error(`\n${failures} contrato(s) no superaron la validacion.`);
  process.exit(1);
}
console.log(
  `\n${schemaFiles.length} esquemas, ${exampleFiles.length} ejemplos y ${openapiFiles.length} documentos OpenAPI validados.`,
);
