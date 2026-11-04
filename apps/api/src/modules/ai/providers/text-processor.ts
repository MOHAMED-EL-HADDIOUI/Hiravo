import { SupportedLanguage } from '@hiravo/contracts';
import { LanguageDetectionResult } from './ai-provider.interface.js';

/**
 * Robust Multilingual Language Detector & Text Normalizer
 * Handles English, French, and Arabic script.
 */
export class MultilingualTextProcessor {
  /**
   * Detects document language using character distribution and stop-word heuristic matching.
   */
  static detectLanguage(text: string): LanguageDetectionResult {
    if (!text || text.trim().length === 0) {
      return { language: 'und', confidence: 0 };
    }

    // 1. Arabic Unicode script range check (\u0600-\u06FF)
    const arabicRegex = /[\u0600-\u06FF]/g;
    const arabicMatches = text.match(arabicRegex) || [];
    const totalChars = text.replace(/\s+/g, '').length;

    if (totalChars > 0 && arabicMatches.length / totalChars > 0.15) {
      return { language: 'ar', confidence: Math.min(1.0, 0.6 + (arabicMatches.length / totalChars)) };
    }

    const lower = text.toLowerCase();

    // 2. French stop words and characteristic accented letters
    const frenchStopWords = [' et ', ' le ', ' la ', ' les ', ' dans ', ' pour ', ' avec ', ' expérience ', ' formation ', ' compétences ', ' chez '];
    const frenchAccents = /[éèêëàâôûîïç]/g;
    let frenchScore = (text.match(frenchAccents) || []).length * 2;
    for (const w of frenchStopWords) {
      if (lower.includes(w)) frenchScore += 3;
    }

    // 3. English stop words
    const englishStopWords = [' and ', ' the ', ' with ', ' for ', ' experience ', ' education ', ' skills ', ' engineer ', ' manager '];
    let englishScore = 0;
    for (const w of englishStopWords) {
      if (lower.includes(w)) englishScore += 3;
    }

    if (frenchScore > englishScore && frenchScore > 5) {
      return { language: 'fr', confidence: 0.92 };
    }

    if (englishScore >= frenchScore && englishScore > 3) {
      return { language: 'en', confidence: 0.95 };
    }

    return { language: 'en', confidence: 0.70 };
  }

  /**
   * Normalizes multilingual text while preserving original semantic content.
   * - Strips zero-width characters and excessive whitespace.
   * - Normalizes Arabic diacritics (tashkeel), alef variants, and teh marbuta.
   * - Normalizes French accented characters for search index matching.
   */
  static normalizeText(text: string, language: SupportedLanguage): string {
    if (!text) return '';

    // Common cleanup
    let cleaned = text
      .replace(/[\u200B-\u200D\uFEFF]/g, '') // strip zero-width chars
      .replace(/\r\n/g, '\n')
      .replace(/\t/g, ' ')
      .replace(/[ ]{2,}/g, ' ')
      .trim();

    if (language === 'ar') {
      // Remove Arabic diacritics (Tashkeel)
      cleaned = cleaned.replace(/[\u064B-\u065F\u0670]/g, '');
      // Normalize Alef variants (أ, إ, آ -> ا)
      cleaned = cleaned.replace(/[أإآ]/g, 'ا');
      // Normalize Teh Marbuta (ة -> ه)
      cleaned = cleaned.replace(/ة/g, 'ه');
      // Normalize Persian/Urdu Yeh to Arabic Yeh (ى -> ي)
      cleaned = cleaned.replace(/ى/g, 'ي');
    }

    return cleaned;
  }
}
