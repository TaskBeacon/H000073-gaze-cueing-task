import { describe, it, expect } from "vitest";
import {
  ExecutionRecorder, resolveValue, StimBank, TaskSettings, type RawStageRow
} from "psyflow-web";
import config from "../config/config.yaml?raw";
import { buildTrials, parseTaskConfig } from "../main";

function simulate(succeed: boolean) {
  const parsed = parseTaskConfig(config);
  const settings = TaskSettings.from_dict(parsed.task_config);
  settings.add_subinfo({subject_id: 999, preview_mode: "demo"});
  settings.triggers = parsed.trigger_config;
  const bank = new StimBank(parsed.stim_config);
  const recorder = new ExecutionRecorder();
  const trials = buildTrials(settings, bank);
  for (const compiled of trials) {
    recorder.ensureTrial(compiled);
    const row = compiled.trial_state;
    for (const unit of compiled.units) {
      const snapshot = recorder.buildSnapshot(compiled.trial_id);
      if (unit.when && !resolveValue(unit.when, snapshot, recorder)) continue;
      const state: Record<string, unknown> = {};
      if (unit.unit_label === "target") {
        state.response = succeed ? row.correct_key : null;
        state.rt = succeed ? .32 : null;
      }
      snapshot.units[unit.unit_label] = state;
      for (const [key, value] of Object.entries(unit.state_patch ?? {})) {
        state[key] = resolveValue(value, snapshot, recorder);
      }
      recorder.storeStageResult(compiled, unit.unit_label, state, {} as RawStageRow, unit.export_to_reduced);
    }
    recorder.finalizeTrial(compiled);
  }
  return recorder.getReducedRows();
}


import { summary } from "../src/utils";

describe("gaze cueing", () => {
  it("resolves a distinct bundled image for every gaze direction", () => {
    const { stim_config } = parseTaskConfig(config);
    const urls = ["face_blank", "face_left", "face_right"].map(id => {
      const face = stim_config[id];
      if (face.type !== "image") throw new Error(id);
      return new URL(face.image).href;
    });
    expect(new Set(urls).size).toBe(3);
    expect(() => parseTaskConfig(config.replace("face_left:", "unused_face:"))).toThrow("face_left");
  });
  it("retains only trial rows in the seeded desktop order", () => {
    const rows = simulate(true);
    expect(rows).toHaveLength(54);
    expect(rows.filter(r => r.is_practice)).toHaveLength(6);
    expect(rows[6]).toMatchObject({ target_letter: "L", condition: "congruent_soa300",
      target_side: "right", target_response_trigger: 51, correct: true });
    expect(rows[7]).toMatchObject({ target_letter: "T", target_response_trigger: 50 });
    expect(summary(rows).cueing_effect_300_ms).toBeCloseTo(0);
  });
  it("keeps missing contrasts undefined", () => {
    const rows = simulate(false);
    expect(rows[6]).toMatchObject({ outcome: "timeout", target_timeout_trigger: 52 });
    expect(summary(rows).cueing_effect_100_ms).toBeNull();
  });
});
