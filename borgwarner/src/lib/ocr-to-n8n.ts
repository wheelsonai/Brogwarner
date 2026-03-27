interface GenericRecord {
  [key: string]: unknown;
}

interface N8nEntity {
  type_: string;
  mention_text: string;
  confidence: number;
  page_anchor: {
    page_refs: Array<{ page: string | number }>;
  };
  properties: N8nEntity[];
}

function isRecord(value: unknown): value is GenericRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function getPage(entity: GenericRecord): string | number {
  const pageFromCamel =
    isRecord(entity.pageAnchor) &&
    Array.isArray(entity.pageAnchor.pageRefs) &&
    isRecord(entity.pageAnchor.pageRefs[0])
      ? entity.pageAnchor.pageRefs[0].page
      : undefined;

  const pageFromSnake =
    isRecord(entity.page_anchor) &&
    Array.isArray(entity.page_anchor.page_refs) &&
    isRecord(entity.page_anchor.page_refs[0])
      ? entity.page_anchor.page_refs[0].page
      : undefined;

  return (pageFromCamel ?? pageFromSnake ?? 0) as string | number;
}

function convertEntity(entity: GenericRecord): N8nEntity {
  const rawProperties = Array.isArray(entity.properties) ? entity.properties : [];
  const properties = rawProperties
    .filter(isRecord)
    .map((item) => convertEntity(item));

  return {
    type_: String(entity.type ?? entity.type_ ?? ""),
    mention_text: String(entity.mentionText ?? entity.mention_text ?? ""),
    confidence: toNumber(entity.confidence, 0),
    page_anchor: {
      page_refs: [
        {
          page: getPage(entity),
        },
      ],
    },
    properties,
  };
}

export function docAiToN8nShape(docAi: unknown): { entities: N8nEntity[] } {
  const root = isRecord(docAi) ? docAi : {};
  const entitiesRaw =
    isRecord(root.document) && Array.isArray(root.document.entities)
      ? root.document.entities
      : Array.isArray(root.entities)
        ? root.entities
        : [];

  const convertedEntities = entitiesRaw
    .filter(isRecord)
    .map((entity) => convertEntity(entity));

  return { entities: convertedEntities };
}
