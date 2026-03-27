interface GenericRecord {
  [key: string]: unknown;
}

function isRecord(value: unknown): value is GenericRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getType(entity: GenericRecord): string {
  const t = entity.type ?? entity.type_;
  return typeof t === "string" && t.length > 0 ? t : "UNKNOWN";
}

export function summarizeDocAi(ocr: unknown) {
  const ocrObj = isRecord(ocr) ? ocr : null;
  const doc = isRecord(ocrObj?.document)
    ? ocrObj.document
    : isRecord(ocrObj?.ocr) && isRecord(ocrObj.ocr.document)
      ? ocrObj.ocr.document
      : ocrObj;
  const entitiesRaw = isRecord(doc) && Array.isArray(doc.entities) ? doc.entities : [];
  const entities = entitiesRaw.filter(isRecord);
  const entityCount = entities.length;

  const topTypesMap: Record<string, number> = {};
  for (const e of entities) {
    const type = getType(e);
    topTypesMap[type] = (topTypesMap[type] || 0) + 1;
  }

  const sampleEntities = entities.slice(0, 3).map((e) => ({
    type: typeof e.type === "string" ? e.type : typeof e.type_ === "string" ? e.type_ : null,
    hasProperties: Array.isArray(e.properties) && e.properties.length > 0,
    mentionTextLen: String(e.mentionText ?? e.mention_text ?? "").length,
    confidence: typeof e.confidence === "number" ? e.confidence : null,
    page0:
      isRecord(e.pageAnchor) &&
      Array.isArray(e.pageAnchor.pageRefs) &&
      isRecord(e.pageAnchor.pageRefs[0])
        ? (e.pageAnchor.pageRefs[0].page as string | number | null | undefined) ?? null
        : isRecord(e.page_anchor) &&
            Array.isArray(e.page_anchor.page_refs) &&
            isRecord(e.page_anchor.page_refs[0])
          ? (e.page_anchor.page_refs[0].page as string | number | null | undefined) ?? null
          : null,
  }));

  const lineCandidates = entities.filter((e) => {
    const type = getType(e).toLowerCase();
    return (
      type.includes("line_no") ||
      type.includes("line") ||
      type.includes("lineitem") ||
      type.includes("line_item")
    );
  });

  const sampleLineCandidates = lineCandidates.slice(0, 3).map((e) => {
    const props = Array.isArray(e.properties) ? e.properties.filter(isRecord) : [];
    return {
      type: typeof e.type === "string" ? e.type : typeof e.type_ === "string" ? e.type_ : null,
      propertiesCount: props.length,
      propertyTypes: props
        .slice(0, 12)
        .map((p) => (typeof p.type === "string" ? p.type : typeof p.type_ === "string" ? p.type_ : null)),
    };
  });

  return {
    entityCount,
    topTypes: Object.entries(topTypesMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25),
    sampleEntities,
    lineCandidateCount: lineCandidates.length,
    sampleLineCandidates,
  };
}

export function summarizeN8nEnvelope(envelope: unknown) {
  const envelopeObj = isRecord(envelope) ? envelope : {};
  const ocr = isRecord(envelopeObj.ocr) ? envelopeObj.ocr : {};
  const document = isRecord(ocr.document) ? ocr.document : {};
  const entsRaw = Array.isArray(document.entities) ? document.entities : [];
  const ents = entsRaw.filter(isRecord);

  const typeCountMap: Record<string, number> = {};
  for (const e of ents) {
    const t =
      typeof e.type_ === "string" ? e.type_ : typeof e.type === "string" ? e.type : "UNKNOWN";
    typeCountMap[t] = (typeCountMap[t] || 0) + 1;
  }

  return {
    envelopeBytes: Buffer.byteLength(JSON.stringify(envelopeObj), "utf8"),
    entityCount: ents.length,
    topTypes: Object.entries(typeCountMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25),
  };
}
