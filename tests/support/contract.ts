/**
 * Validates responses against the schemas in spec/openapi.yml.
 *
 * The spec is OpenAPI 3.1, whose schemas are JSON Schema 2020-12, so Ajv can
 * check them directly once the component schemas are gathered under $defs.
 */
import fs from 'node:fs';
import path from 'node:path';
import Ajv2020, { ErrorObject, ValidateFunction } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import YAML from 'yaml';

const spec = YAML.parse(fs.readFileSync(path.join(__dirname, '../../spec/openapi.yml'), 'utf8'));

function rewriteRefs(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(rewriteRefs);
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = k === '$ref' && typeof v === 'string' ? v.replace('#/components/schemas/', 'spec#/$defs/') : rewriteRefs(v);
    }
    return out;
  }
  return node;
}

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema({ $id: 'spec', $defs: rewriteRefs(spec.components.schemas) as object });

const compiled = new Map<string, ValidateFunction>();

/** The JSON schema of a named response in components.responses (e.g. "UserResponse"). */
export function responseValidator(name: string): ValidateFunction {
  let v = compiled.get(name);
  if (!v) {
    const schema = spec.components.responses[name]?.content?.['application/json']?.schema;
    if (!schema) throw new Error(`no JSON schema for response ${name}`);
    v = ajv.compile(rewriteRefs(schema) as object);
    compiled.set(name, v);
  }
  return v;
}

export function schemaErrors(name: string, body: unknown): string[] {
  const v = responseValidator(name);
  if (v(body)) return [];
  return (v.errors ?? []).map((e: ErrorObject) => `${e.instancePath || '(root)'} ${e.message}${e.params && 'additionalProperty' in e.params ? ` (${(e.params as any).additionalProperty})` : ''}`);
}

/** Documented status codes for an operation, from the spec. */
export function documentedStatuses(operationId: string): string[] {
  for (const ops of Object.values<any>(spec.paths)) {
    for (const op of Object.values<any>(ops)) {
      if (op?.operationId === operationId) return Object.keys(op.responses);
    }
  }
  throw new Error(`unknown operation ${operationId}`);
}
