export interface ParsedSgw3015sFrame {
  valid: boolean;
  overload: boolean;
  stable: boolean | null;
  mode: 'GROSS' | 'NET' | null;
  rawWeightKg: number | null;
  weightKg: number | null;
  unit: 'kg' | 'g' | 'ton' | 'lb';
  rawFrame: string;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Splits incoming ASCII RS-232 byte/string buffer into complete frames.
 * Supports CRLF (\r\n), LF (\n), CR (\r), and ETX (\x03) delimiters used by GSC SGW-3015s.
 */
export function splitSgw3015sFrames(buffer: string): { frames: string[]; remainder: string } {
  const parts = buffer.split(/\r\n|\r|\n|\x03/);
  const remainder = parts.pop() ?? '';
  const frames = parts
    .map((p) => p.replace(/[\x00-\x02\x04-\x1F\x7F]/g, '').trim())
    .filter((p) => p.length > 0);
  return { frames, remainder };
}

/**
 * Parses a single ASCII frame from GSC SGW-3015 / SGW-3015s weighing indicator.
 *
 * Supported formats include:
 * - "  150.5 kg" / "-  12.5 kg" / "+001250"
 * - "ST,GS,+00125.0kg" / "US,GS,  125.0 kg" / "ST,NT,  1250 kg"
 * - "GROSS:   1250 kg" / "NET   1250.0 kg" / "WT:1250.0kg"
 * - "OL,GS,-------" / "OVER" / "ERR"
 */
export function parseSgw3015sFrame(rawInput: string): ParsedSgw3015sFrame {
  const rawFrame = rawInput.replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!rawFrame) {
    return {
      valid: false,
      overload: false,
      stable: null,
      mode: null,
      rawWeightKg: null,
      weightKg: null,
      unit: 'kg',
      rawFrame,
    };
  }

  const upper = rawFrame.toUpperCase();

  let stable: boolean | null = null;
  if (/\bST\b|^ST[, ]/.test(upper)) stable = true;
  else if (/\bUS\b|^US[, ]/.test(upper)) stable = false;

  let mode: 'GROSS' | 'NET' | null = null;
  if (/\b(GS|GROSS)\b|[, ]GS[, ]/.test(upper)) mode = 'GROSS';
  else if (/\b(NT|NET)\b|[, ]NT[, ]/.test(upper)) mode = 'NET';

  if (
    /\b(OL|OFL|OVER|ERR|ERROR)\b/.test(upper) ||
    /------|\+\+\+\+\+\+|H---|L---/.test(upper)
  ) {
    return {
      valid: false,
      overload: true,
      stable,
      mode,
      rawWeightKg: null,
      weightKg: null,
      unit: 'kg',
      rawFrame,
    };
  }

  // Detect unit (default kg for batching indicators)
  let unit: 'kg' | 'g' | 'ton' | 'lb' = 'kg';
  if (/(?:^|[\d\s,])KG\b/i.test(rawFrame)) {
    unit = 'kg';
  } else if (/(?:^|[\d\s,])(TON|MT|T)\b/i.test(rawFrame)) {
    unit = 'ton';
  } else if (/(?:^|[\d\s,])LB\b/i.test(rawFrame)) {
    unit = 'lb';
  } else if (/(?:^|[\d\s,])G\b/i.test(rawFrame)) {
    unit = 'g';
  }

  // Match signed numeric weight, allowing optional spaces between sign and digits (e.g. "-   12.5 kg")
  const match = rawFrame.match(/([+-])?\s*(\d+(?:[.,]\d+)?)/);
  if (!match) {
    return {
      valid: false,
      overload: false,
      stable,
      mode,
      rawWeightKg: null,
      weightKg: null,
      unit,
      rawFrame,
    };
  }

  const sign = match[1] === '-' ? -1 : 1;
  // Normalize decimal comma if no dot exists (e.g. "150,5" -> "150.5"); strip thousand comma if dot also exists
  let numToken = match[2];
  if (numToken.includes(',') && !numToken.includes('.')) {
    const parts = numToken.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      numToken = `${parts[0]}.${parts[1]}`;
    } else {
      numToken = numToken.replace(/,/g, '');
    }
  } else {
    numToken = numToken.replace(/,/g, '');
  }

  const parsedNum = Number(numToken);
  if (!Number.isFinite(parsedNum)) {
    return {
      valid: false,
      overload: false,
      stable,
      mode,
      rawWeightKg: null,
      weightKg: null,
      unit,
      rawFrame,
    };
  }

  let rawWeightKg = sign * parsedNum;
  if (unit === 'g') rawWeightKg = rawWeightKg / 1000;
  else if (unit === 'ton') rawWeightKg = rawWeightKg * 1000;
  else if (unit === 'lb') rawWeightKg = rawWeightKg * 0.45359237;

  const roundedRaw = round1(rawWeightKg);
  const clampedKg = Math.max(0, roundedRaw);

  return {
    valid: true,
    overload: false,
    stable,
    mode,
    rawWeightKg: roundedRaw,
    weightKg: clampedKg,
    unit,
    rawFrame,
  };
}
