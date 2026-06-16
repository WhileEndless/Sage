/**
 * MCP servers emit full JSON Schema (draft 2020-12). Small local models
 * like Gemma 4 struggle with $ref, oneOf/allOf/anyOf, recursive schemas,
 * and unnecessary metadata. This module trims schemas down to a minimal
 * shape that LM Studio/Ollama tool-call templates handle reliably.
 */

type Json = unknown;

const MAX_DEPTH = 6;

export function sanitizeForLLM(schema: Json): Record<string, unknown> {
  const out = clean(schema, 0);
  // Ensure top-level is always { type: "object", properties: {...} }
  if (!out || typeof out !== 'object' || Array.isArray(out)) {
    return { type: 'object', properties: {} };
  }
  const obj = out as Record<string, unknown>;
  if (obj.type !== 'object') {
    return { type: 'object', properties: {} };
  }
  if (!obj.properties || typeof obj.properties !== 'object') {
    obj.properties = {};
  }
  return obj;
}

function clean(node: Json, depth: number): Json {
  if (depth > MAX_DEPTH) return { type: 'object' };
  if (node === null || node === undefined) return undefined;
  if (typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    return node.map(item => clean(item, depth + 1));
  }

  const src = node as Record<string, Json>;
  const dst: Record<string, Json> = {};

  // Strip metadata that confuses small models
  const drop = new Set([
    '$schema', '$id', '$defs', 'definitions', '$ref', '$comment',
    'examples', 'default', 'readOnly', 'writeOnly', 'deprecated',
    'contentMediaType', 'contentEncoding',
  ]);

  // Flatten compositional keywords — keep first branch only
  if (Array.isArray(src.oneOf) && src.oneOf.length > 0) {
    return clean(src.oneOf[0], depth);
  }
  if (Array.isArray(src.anyOf) && src.anyOf.length > 0) {
    return clean(src.anyOf[0], depth);
  }
  if (Array.isArray(src.allOf) && src.allOf.length > 0) {
    // Merge allOf children shallowly
    const merged: Record<string, Json> = {};
    for (const branch of src.allOf as Json[]) {
      const c = clean(branch, depth + 1);
      if (c && typeof c === 'object' && !Array.isArray(c)) {
        Object.assign(merged, c);
      }
    }
    return merged;
  }

  for (const [k, v] of Object.entries(src)) {
    if (drop.has(k)) continue;
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const propsOut: Record<string, Json> = {};
      for (const [propKey, propVal] of Object.entries(v as Record<string, Json>)) {
        propsOut[propKey] = clean(propVal, depth + 1);
      }
      dst.properties = propsOut;
    } else if (k === 'items') {
      dst.items = clean(v, depth + 1);
    } else if (k === 'enum' && Array.isArray(v)) {
      dst.enum = v.slice(0, 24); // cap enum size
    } else if (k === 'description' && typeof v === 'string') {
      dst.description = v.length > 240 ? v.slice(0, 237) + '…' : v;
    } else {
      dst[k] = clean(v, depth + 1);
    }
  }

  return dst;
}
