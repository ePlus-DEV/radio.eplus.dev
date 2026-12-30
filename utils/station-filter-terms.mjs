import { stationCatalogFacts } from './station-catalog-facts.mjs';
import { stationTechnicalDetails } from './station-technical-details.mjs';

// Use the same public facts and evidence rules as the station page.
// Never index raw stream links, provider tokens or unverified bitrate claims.
export function stationFilterTerms(meta) {
  const { category, language } = stationCatalogFacts(meta);
  const terms = new Set([category, language]);
  const alternatives = Array.isArray(meta?.streams) ? meta.streams : [];
  for (const source of [meta, ...alternatives]) {
    const details = stationTechnicalDetails(source);
    if (details.codecEvidence === 'verified') terms.add(details.codec);
    if (details.bitrateEvidence === 'verified') terms.add(details.bitrateKbps + 'kbps');
    for (const variant of details.variants || []) {
      terms.add(variant.codec);
      terms.add(variant.bitrateKbps + 'kbps');
    }
  }
  return [...terms].filter(Boolean).join(' ');
}
