import { live, openapi } from './openapi.ts';

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

type Field = {
  $ref?: string; type?: string; description?: string; default?: unknown; enum?: string[]; minimum?: number; maximum?: number;
  properties?: Record<string, Field>; items?: Field; required?: string[]; example?: unknown;
};
type Operation = {
  summary: string; description?: string; parameters: { name: string; in: string; required: boolean; schema: Field; description?: string }[];
  'x-query'?: Record<string, string>;
  requestBody?: { content: { 'application/json': { schema: { $ref: string }; example: object } } };
  responses: { '200': { content: Record<string, { schema: Field; example?: unknown }> } };
};

function fieldRow(name: string, schema: Field, required = false, description?: string): string {
  const info = [description ?? schema.description, schema.enum?.join(' / '),
    schema.maximum !== undefined ? `${schema.minimum ?? 0}–${schema.maximum}` : '',
    schema.default !== undefined ? 'Default ' + schema.default : ''].filter(Boolean).join(' · ');
  return `<tr><td><code>${escape(name)}</code></td><td>${required ? 'Required' : 'Optional'}</td><td>${escape(info || schema.type || 'Decimal or decimal string')}</td></tr>`;
}

function bodyRows(schema: Field, prefix = ''): string {
  return Object.entries(schema.properties ?? {}).map(([key, field]) => {
    const name = prefix + key;
    return fieldRow(name, field, schema.required?.includes(key), field.items?.$ref === '#/components/schemas/PersonInput' ? 'Array of names or {id, name} objects' : undefined) + bodyRows(field.items ?? field, name + (field.items ? '[].' : '.'));
  }).join('');
}

function endpoint(path: string, method: string, op: Operation): string {
  const body = op.requestBody?.content['application/json'];
  const query = new URLSearchParams(op['x-query']).toString();
  const request = "curl '" + live + path + (query ? '?' + query : '') + "'" +
    (body ? " -H 'Content-Type: application/json' -d '" + JSON.stringify(body.example) + "'" : '');
  const params = op.parameters.map(p => fieldRow(p.name + (p.in === 'header' ? ' (header)' : ''), p.schema, p.required, p.description)).join('');
  const schema = body && openapi.components.schemas[body.schema.$ref.split('/').pop() as keyof typeof openapi.components.schemas];
  const json = op.responses['200'].content['application/json'];
  const example = json?.example ?? json?.schema.example;
  const preview = example === undefined || path === '/v1/locales' || path === '/v1/currencies';
  const output = example === undefined ? (path === '/' ? '<!doctype html>' : path === '/llms.txt' ?
    'FairBill: split bills with exact currency rounding. Free, no key, CORS enabled.' : JSON.stringify({ openapi: openapi.openapi, info: openapi.info }, null, 2)) :
    JSON.stringify(example, (_key, value) => preview && Array.isArray(value) ? value.slice(0, 2) : value, 2);
  return `<details class="endpoint"><summary><strong class="method">${method.toUpperCase()}</strong> <code>${path}</code><span>${escape(op.summary)}</span></summary>
    <div class="inside"><p>${escape(op.description ?? op.summary)}</p>
    <div class="scroll"><table><thead><tr><th>Parameter</th><th>Use</th><th>Values</th></tr></thead><tbody>${params}</tbody></table></div>
    ${schema ? '<div class="scroll"><table><thead><tr><th>JSON field</th><th>Use</th><th>Values</th></tr></thead><tbody>' + bodyRows(schema as Field) + '</tbody></table></div>' : ''}
    <h4>Example request</h4><pre tabindex="0" dir="ltr">${escape(request)}</pre>
    <h4>Example response${preview ? ' (excerpt)' : ''}</h4><pre tabindex="0" dir="ltr">${escape(output)}</pre></div></details>`;
}

export function reference() {
  return Object.entries(openapi.paths).sort(([a], [b]) => {
    const rank = (path: string) => path.startsWith('/v1/split/') ? 0 : path.startsWith('/v1/') ? 1 : 2;
    return rank(a) - rank(b);
  }).map(([path, entry]) => Object.entries(entry).map(([method, operation]) =>
    endpoint(path, method, operation as Operation)).join('')).join('');
}
