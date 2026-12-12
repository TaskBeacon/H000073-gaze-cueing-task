import {
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial,
  type ReducedTrialRow
} from "psyflow-web";
import { runTrial } from "./src/run_trial";
import { plans, summary, type TrialPlan } from "./src/utils";

type Settings = TaskSettings & Record<string, unknown>;
const TASK_ID = "H000073-gaze-cueing-task";

async function loadTask() {
  const response = await fetch(
    new URL("./config/config.yaml", import.meta.url)
  );
  if (!response.ok) throw new Error("Failed to load gaze cueing config");
  return parseTaskConfig(await response.text());
}

export function parseTaskConfig(yaml: string) {
  const parsed = parsePsyflowConfig(yaml, import.meta.url);
  // A relative path inside YAML alone is invisible to the production bundler.
  const faces = {
    face_blank: new URL("./assets/face_blank.png", import.meta.url).href,
    face_left: new URL("./assets/face_left.png", import.meta.url).href,
    face_right: new URL("./assets/face_right.png", import.meta.url).href
  };
  for (const [id, url] of Object.entries(faces)) {
    const spec = parsed.stim_config[id];
    if (spec?.type !== "image") throw new Error("Missing gaze image: " + id);
    spec.image = url;
  }
  return parsed;
}

function waitScreen(
  stimBank: StimBank,
  id: string,
  stimId: string,
  index: number,
  values?: (rows: ReducedTrialRow[]) => Record<string, unknown>
): CompiledTrial {
  const trial = new TrialBuilder({
    trial_id: id,
    block_id: id,
    trial_index: index,
    condition: id
  });
  const unit = trial.unit(id).addStim(
    values
      ? (_snapshot, runtime) =>
          stimBank.get_and_format(stimId, values(runtime.getReducedRows()))
      : stimBank.get(stimId)
  );
  set_trial_context(unit, {
    trial_id: id,
    phase: id,
    valid_keys: ["space"],
    block_id: id,
    condition_id: id,
    task_factors: { stage: id },
    stim_id: stimId
  });
  unit.waitAndContinue({ keys: ["space"] });
  return trial.excludeFromReduced().build();
}

function compileTrial(
  settings: Settings,
  stimBank: StimBank,
  plan: TrialPlan,
  blockId: string
) {
  const trial = new TrialBuilder({
    trial_id: next_trial_id(),
    block_id: blockId,
    trial_index: plan.trial_index_in_block,
    condition: plan.condition
  });
  runTrial(trial, plan, { settings, stimBank });
  return trial.build();
}

export function buildTrials(settings: TaskSettings, stimBank: StimBank) {
  reset_trial_counter();
  const seed = Number(settings.random_seed ?? 73073);
  const keys = settings.key_list as string[];
  const practice = plans({ practice: true, seed, keys });
  const scored = plans({
    practice: false, keys,
    seed,
    repetitionsPerCell: Number(settings.scored_repetitions_per_cell ?? 2),
    compactScored: Boolean(settings.compact_scored)
  });
  const trials = [
    waitScreen(stimBank, "instruction", "instruction", -2),
    ...practice.map((plan) =>
      compileTrial(settings, stimBank, plan, "practice")
    ),
    waitScreen(stimBank, "practice_summary", "practice_summary", -1),
    ...scored.map((plan) => compileTrial(settings, stimBank, plan, "scored"))
  ];
  trials.push(
    waitScreen(stimBank, "good_bye", "good_bye", 9999, (rows) => {
      const result = summary(rows);
      const effect = (value: number | null) => value == null ? "N/A" : value.toFixed(0);
      const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
      return {
        accuracy: percent(result.accuracy),
        t_accuracy: percent(result.letter_t_accuracy),
        l_accuracy: percent(result.letter_l_accuracy),
        effect100: effect(result.cueing_effect_100_ms),
        effect300: effect(result.cueing_effect_300_ms),
        effect700: effect(result.cueing_effect_700_ms)
      };
    })
  );
  return trials;
}

export async function main(root: HTMLElement) {
  const parsed = await loadTask();
  const settings = TaskSettings.from_dict(parsed.task_config) as Settings;
  settings.triggers = parsed.trigger_config;
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: "Gaze Cueing Task",
    task_description:
      "Browser companion for canonical T000073 gaze cueing.",
    settings,
    subInfo: new SubInfo(parsed.subform_config),
    stimBank,
    buildTrials: () => buildTrials(settings, stimBank)
  });
}

export default main;
