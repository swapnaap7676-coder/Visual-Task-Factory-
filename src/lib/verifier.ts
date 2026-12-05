import { BenchmarkQuestion, VerificationResult } from '../types/benchmark';

function normalizeToken(input: string): string {
  return input
    .toLowerCase()
    .replace(/[`*"'_]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[.!?,;:]+$/g, '')
    .trim();
}

function extractCandidateSegment(rawResponse: string): string {
  const trimmed = rawResponse.trim();
  if (!trimmed) return '';

  // Priority 1: Explicit "FINAL ANSWER: ..." line
  const finalMatch = trimmed.match(/final\s*answer\s*[:\-]\s*(.+)/i);
  if (finalMatch && finalMatch[1]) {
    return finalMatch[1].split('\n')[0].trim();
  }

  // Priority 2: Explicit "Answer: ..." line
  const answerMatch = trimmed.match(/(?:^|\n)\s*answer\s*[:\-]\s*(.+)/i);
  if (answerMatch && answerMatch[1]) {
    return answerMatch[1].split('\n')[0].trim();
  }

  // Priority 3: Last non-empty line if concise, else full response
  const lines = trimmed
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines[lines.length - 1] || trimmed;
}

function parseNumericFromText(text: string): number | null {
  const cleaned = text.replace(/,/g, '');
  const matches = cleaned.match(/[+-]?\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return null;
  // Take the last number in the candidate answer segment (handles "Total is 42")
  const val = Number(matches[matches.length - 1]);
  return Number.isFinite(val) ? val : null;
}

/**
 * Pure deterministic JavaScript verifier — completely independent of any AI model.
 */
export function verifyAnswerDeterministically(
  question: BenchmarkQuestion,
  rawResponse: string
): VerificationResult {
  const candidateRaw = extractCandidateSegment(rawResponse);
  const candidateNorm = normalizeToken(candidateRaw);
  const expectedNorm = normalizeToken(question.expectedAnswer);

  if (!candidateNorm) {
    return {
      isCorrect: false,
      extractedAnswer: '(empty)',
      expectedAnswer: question.expectedAnswer,
      errorDelta: null,
      errorCategory: 'unparseable',
      verificationRule: 'Empty response received; cannot match ground truth.',
    };
  }

  // Numeric & percentage verification
  if (
    (question.answerType === 'number' || question.answerType === 'percentage') &&
    typeof question.expectedNumeric === 'number'
  ) {
    const parsed = parseNumericFromText(candidateRaw);
    if (parsed === null) {
      return {
        isCorrect: false,
        extractedAnswer: candidateRaw,
        expectedAnswer: question.expectedAnswer,
        errorDelta: null,
        errorCategory: 'unparseable',
        verificationRule: 'Numeric extraction failed: no valid number found in final answer.',
      };
    }

    const delta = Number((parsed - question.expectedNumeric).toFixed(4));
    const absDelta = Math.abs(delta);
    const formattedExtracted =
      question.answerType === 'percentage' ? `${parsed}%` : String(parsed);

    if (absDelta === 0) {
      return {
        isCorrect: true,
        extractedAnswer: formattedExtracted,
        expectedAnswer: question.expectedAnswer,
        errorDelta: 0,
        errorCategory: 'exact_match',
        verificationRule: `Exact numeric equality: ${parsed} === ${question.expectedNumeric}.`,
      };
    }

    if (absDelta <= question.tolerance) {
      return {
        isCorrect: true,
        extractedAnswer: formattedExtracted,
        expectedAnswer: question.expectedAnswer,
        errorDelta: delta,
        errorCategory: 'within_tolerance',
        verificationRule: `Within visual estimation tolerance: |${parsed} - ${question.expectedNumeric}| = ${absDelta} <= ±${question.tolerance}.`,
      };
    }

    const category =
      question.skill === 'counting' || question.skill === 'spatial'
        ? 'count_mismatch'
        : 'numeric_drift';

    return {
      isCorrect: false,
      extractedAnswer: formattedExtracted,
      expectedAnswer: question.expectedAnswer,
      errorDelta: delta,
      errorCategory: category,
      verificationRule: `Outside tolerance: |${parsed} - ${question.expectedNumeric}| = ${absDelta} > ±${question.tolerance}.`,
    };
  }

  // Categorical / Text / Color-Shape / Period-Pair verification
  const validTargets = [expectedNorm, ...(question.acceptedAliases ?? []).map(normalizeToken)];

  // Direct exact normalized match
  if (validTargets.includes(candidateNorm)) {
    return {
      isCorrect: true,
      extractedAnswer: candidateRaw,
      expectedAnswer: question.expectedAnswer,
      errorDelta: null,
      errorCategory: 'exact_match',
      verificationRule: `Exact canonical token match against "${question.expectedAnswer}".`,
    };
  }

  // Substring word-boundary match inside a short sentence (e.g., "The largest segment is Alpha")
  for (const target of validTargets) {
    const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|\\b)${escaped}(?:\\b|$)`, 'i');
    if (regex.test(candidateNorm)) {
      return {
        isCorrect: true,
        extractedAnswer: candidateRaw,
        expectedAnswer: question.expectedAnswer,
        errorDelta: null,
        errorCategory: 'exact_match',
        verificationRule: `Canonical label "${target}" verified by boundary token match in extracted answer.`,
      };
    }
  }

  return {
    isCorrect: false,
    extractedAnswer: candidateRaw,
    expectedAnswer: question.expectedAnswer,
    errorDelta: null,
    errorCategory: 'wrong_category',
    verificationRule: `Extracted "${candidateRaw}" does not match expected canonical label "${question.expectedAnswer}".`,
  };
}
