import { describe, expect, it } from "vitest";
import { geminiToolDeclarations } from "./tools.js";

const GEMINI_SCHEMA_FIELDS = new Set([
  "type",
  "format",
  "title",
  "description",
  "nullable",
  "enum",
  "items",
  "maxItems",
  "minItems",
  "properties",
  "required",
  "minProperties",
  "maxProperties",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "pattern",
  "example",
  "anyOf",
  "propertyOrdering",
  "default",
]);

function assertGeminiSchema(schema: unknown, path: string): void {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return;
  for (const [key, value] of Object.entries(schema)) {
    expect(GEMINI_SCHEMA_FIELDS.has(key), `${path} uses unsupported schema field ${key}`).toBe(true);
    if (key === "properties" && value && typeof value === "object" && !Array.isArray(value)) {
      for (const [propertyName, nested] of Object.entries(value)) {
        assertGeminiSchema(nested, `${path}.properties.${propertyName}`);
      }
      continue;
    }
    if (key === "items") {
      assertGeminiSchema(value, `${path}.items`);
      continue;
    }
    if (key === "anyOf" && Array.isArray(value)) {
      value.forEach((nested, index) => assertGeminiSchema(nested, `${path}.anyOf[${index}]`));
    }
  }
}

describe("geminiToolDeclarations", () => {
  it("omits additionalProperties from every tool parameters schema", () => {
    expect(geminiToolDeclarations).toHaveLength(5);
    for (const tool of geminiToolDeclarations) {
      expect(tool.parameters).not.toHaveProperty("additionalProperties");
      expect(JSON.stringify(tool.parameters)).not.toContain("additionalProperties");
    }
  });

  it("uses only Gemini Schema fields in tool parameters", () => {
    for (const tool of geminiToolDeclarations) {
      assertGeminiSchema(tool.parameters, `${tool.name}.parameters`);
    }
  });
});
