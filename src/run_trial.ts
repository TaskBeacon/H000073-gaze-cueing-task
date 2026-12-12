import {
  set_trial_context,
  type StimBank,
  type TaskSettings,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";
import type { TrialPlan } from "./utils";

type Settings = TaskSettings & Record<string, unknown>;

const duration = (settings: Settings, key: string, fallback: number) => {
  const value = Number(settings[key]);
  return Number.isFinite(value) ? value : fallback;
};

const triggerMap = (settings: Settings) => {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers?.map && typeof triggers.map === "object")
    ? triggers.map
    : triggers) as Record<string, number>;
};

const targetResponse = (snapshot: TrialSnapshot) => {
  const value = snapshot.units.target?.response;
  return typeof value === "string" && value ? value : null;
};

export function runTrial(
  trial: TrialBuilder,
  plan: TrialPlan,
  options: { settings: Settings; stimBank: StimBank }
) {
  const { settings, stimBank } = options;
  const triggers = triggerMap(settings);
  const keys = settings.key_list as string[];
  const keyCodes = { [keys[0]]: triggers.response_t, [keys[1]]: triggers.response_l };
  Object.entries({ ...plan, phase: "target", block_idx: plan.is_practice ? -1 : 0,
    subject_id: settings.subject_id, run_mode: settings.preview_mode === "demo" ? "demo" : "human" }).forEach(([key, value]) =>
    trial.setTrialState(key, value)
  );

  const context = (
    unit: any,
    phase: string,
    deadline: number,
    keys: string[],
    stimId: string
  ) =>
    set_trial_context(unit, {
      trial_id: trial.trial_id,
      phase,
      deadline_s: deadline,
      valid_keys: keys,
      block_id: trial.block_id,
      condition_id: plan.condition_id,
      task_factors: { ...plan, stage: phase },
      stim_id: stimId
    });

  const fixationDuration = duration(settings, "fixation_duration", 0.675);
  const fixation = trial.unit("fixation").addStim(stimBank.get("fixation"));
  context(fixation, "fixation", fixationDuration, [], "fixation");
  fixation.show({
    duration: fixationDuration,
    onset_trigger: triggers.fixation
  }).to_dict();

  const previewDuration = duration(settings, "face_preview_duration", 0.9);
  const preview = trial
    .unit("face_preview")
    .addStim(stimBank.get("face_blank"));
  context(preview, "face_preview", previewDuration, [], "face_blank");
  preview.show({
    duration: previewDuration,
    onset_trigger: triggers.face_preview
  }).to_dict();

  const faceName = `face_${plan.gaze_direction}`;
  const cueDuration = plan.soa_ms / 1000;
  const cue = trial.unit("gaze_cue").addStim(stimBank.get(faceName));
  context(cue, "gaze_cue", cueDuration, [], faceName);
  cue.show({
    duration: cueDuration,
    onset_trigger: triggers[`gaze_${plan.gaze_direction}_${plan.soa_ms}`]
  }).to_dict();

  const responseWindow = duration(settings, "response_window", 3.8);
  const target = trial
    .unit("target")
    .addStim(stimBank.get(faceName))
    .addStim(
      stimBank.rebuild("target", {
        text: plan.target_letter,
        pos: [plan.target_x, 0]
      })
    );
  context(
    target,
    "target",
    responseWindow,
    keys,
    `target_${plan.target_letter}_${plan.target_side}`
  );
  target.captureResponse({
    keys: keys,
    correct_keys: [plan.correct_key],
    duration: responseWindow,
    onset_trigger:
      triggers[`target_${plan.validity}_${plan.target_side}`],
    response_trigger: keyCodes,
    timeout_trigger: triggers.timeout,
    terminate_on_response: true
  }).set_state({
    response_trigger: (s: TrialSnapshot) => keyCodes[String(targetResponse(s))] ?? null,
    timeout_trigger: (s: TrialSnapshot) => targetResponse(s) ? null : triggers.timeout
  }).to_dict();

  const feedbackDuration = duration(settings, "feedback_duration", 0.675);
  const feedback = trial.unit("feedback").addStim((snapshot) => {
    const response = targetResponse(snapshot);
    return stimBank.get(
      response !== null && response === plan.correct_key
        ? "feedback_correct"
        : "feedback_incorrect"
    );
  });
  context(feedback, "feedback", feedbackDuration, [], "feedback");
  feedback.show({
    duration: feedbackDuration,
    onset_trigger: triggers.feedback
  }).to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    const response = targetResponse(snapshot);
    const correct = response === plan.correct_key;
    const cueTime = snapshot.units.gaze_cue?.onset_time_monotonic_s;
    const targetTime = snapshot.units.target?.onset_time_monotonic_s;
    helpers.setTrialState("soa_observed_ms", typeof targetTime === "number" && typeof cueTime === "number"
      ? (targetTime - cueTime) * 1000 : null);
    helpers.setTrialState("response_key", response ?? "");
    helpers.setTrialState("response_rt", snapshot.units.target?.rt ?? null);
    helpers.setTrialState("correct", correct);
    helpers.setTrialState(
      "outcome",
      response === null ? "timeout" : correct ? "correct" : "incorrect"
    );
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;
