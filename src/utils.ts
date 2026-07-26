import type { ReducedTrialRow } from "psyflow-web";

export type Validity = "congruent" | "incongruent";
export type SoaMs = 100 | 300 | 700;
export type Side = "left" | "right";
export type TargetLetter = "T" | "L";

export interface TrialPlan {
  condition: string;
  condition_id: string;
  validity: Validity;
  soa_ms: SoaMs;
  target_side: Side;
  gaze_direction: Side;
  target_letter: TargetLetter;
  correct_key: "h" | "space";
  target_x: -6 | 6;
  is_practice: boolean;
  trial_index_in_block: number;
}

function record(
  validity: Validity,
  soaMs: SoaMs,
  targetSide: Side,
  targetLetter: TargetLetter
) {
  const gazeDirection: Side =
    validity === "congruent"
      ? targetSide
      : targetSide === "left"
        ? "right"
        : "left";
  return {
    validity,
    soa_ms: soaMs,
    target_side: targetSide,
    gaze_direction: gazeDirection,
    target_letter: targetLetter,
    correct_key: targetLetter === "T" ? ("h" as const) : ("space" as const),
    target_x: targetSide === "left" ? (-6 as const) : (6 as const)
  };
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  let state = seed >>> 0;
  const random = () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index]
    ];
  }
  return shuffled;
}

export function plans(options: {
  practice: boolean;
  seed: number;
  repetitionsPerCell?: number;
  compactScored?: boolean;
}): TrialPlan[] {
  const validity: Validity[] = ["congruent", "incongruent"];
  const soa: SoaMs[] = [100, 300, 700];
  const base = validity.flatMap((value) =>
    soa.map((soaMs) => [value, soaMs] as const)
  );
  const compact = options.practice || options.compactScored;
  const records = compact
    ? base.map(([value, soaMs], index) =>
        record(
          value,
          soaMs,
          index % 2 === 0 ? "left" : "right",
          [0, 3, 4].includes(index) ? "T" : "L"
        )
      )
    : validity.flatMap((value) =>
        soa.flatMap((soaMs) =>
          (["left", "right"] as Side[]).flatMap((side) =>
            (["T", "L"] as TargetLetter[]).flatMap((letter) =>
              Array.from(
                { length: Number(options.repetitionsPerCell ?? 2) },
                () => record(value, soaMs, side, letter)
              )
            )
          )
        )
      );
  return seededShuffle(
    records,
    options.seed + (options.practice ? 1 : 100)
  ).map((item, index) => {
    const condition = `${item.validity}_soa${item.soa_ms}`;
    return {
      ...item,
      condition,
      condition_id: condition,
      is_practice: options.practice,
      trial_index_in_block: index
    };
  });
}

const truthy = (value: unknown) =>
  value === true || String(value).toLowerCase() === "true";

export function summary(rows: ReducedTrialRow[]) {
  const scored = rows.filter((row) => !truthy(row.is_practice));
  const accuracy = (items: ReducedTrialRow[]) =>
    items.length
      ? items.filter((item) => truthy(item.correct)).length / items.length
      : 0;
  const meanCorrectRt = (items: ReducedTrialRow[]) => {
    const values = items
      .filter((item) => truthy(item.correct))
      .map((item) => Number(item.response_rt))
      .filter(Number.isFinite);
    return values.length
      ? values.reduce((total, value) => total + value, 0) / values.length
      : 0;
  };
  const result: Record<string, number> = {
    accuracy: accuracy(scored),
    letter_t_accuracy: accuracy(
      scored.filter((row) => row.target_letter === "T")
    ),
    letter_l_accuracy: accuracy(
      scored.filter((row) => row.target_letter === "L")
    )
  };
  ([100, 300, 700] as SoaMs[]).forEach((soaMs) => {
    const atSoa = scored.filter((row) => Number(row.soa_ms) === soaMs);
    const congruent = atSoa.filter((row) => row.validity === "congruent");
    const incongruent = atSoa.filter((row) => row.validity === "incongruent");
    result[`cueing_effect_${soaMs}_ms`] =
      (meanCorrectRt(incongruent) - meanCorrectRt(congruent)) * 1000;
  });
  return result;
}
