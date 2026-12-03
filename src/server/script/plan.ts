import { z } from "zod";
import type { ScriptUnit, WordTargets } from "../../lib/script-split";
import type { ChannelPreset } from "../../types/episode";

/**
 * Τι επιστρέφει το LLM: πού ξεκινά κάθε σκηνή και τον τίτλο της. Το κείμενο της αφήγησης δεν
 * το ξαναγράφει ποτέ, άρα το σενάριο μένει λέξη προς λέξη όπως το έγραψε ο χρήστης.
 */
export const scenePlanSchema = z.object({
  scenes: z.array(
    z.object({
      startUnit: z.number().int(),
      title: z.string(),
    }),
  ),
});

export type ScenePlan = z.infer<typeof scenePlanSchema>;

/** Το ίδιο σχήμα σε JSON Schema για το strict mode του OpenAI. */
export const SCENE_PLAN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scenes"],
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["startUnit", "title"],
        properties: {
          startUnit: { type: "integer" },
          title: { type: "string" },
        },
      },
    },
  },
} as const;

export function buildScenePlanRequest(
  units: readonly ScriptUnit[],
  targets: WordTargets,
  targetSeconds: number,
  preset: ChannelPreset,
): { system: string; user: string } {
  const system = `You split a narration script for a faceless video into scenes. Each scene is one shot: a single still image stays on screen, with a slow Ken Burns move, while its lines are narrated and shown as subtitles.

The script has already been cut into numbered units (sentences or parts of long sentences). You decide where each scene starts and write its title. You never rewrite the script.

How to group:
- A scene is a run of consecutive units. Return the number of the unit where each scene starts, in order. The first scene starts at unit 1.
- Aim for ${targets.min}-${targets.max} words per scene, about ${targetSeconds} seconds of narration. A scene can be shorter when the picture clearly has to change, and longer only when one unit alone exceeds the limit.
- Start a new scene when what the viewer should see changes: a new place, person, object, time or idea. A line marked with ¶ begins a new paragraph, which is usually a good place to start a scene.

How to title:
- Write each title in the language of the script.
- The title describes the image for that scene: who or what is in it and where, so someone can pick or generate the picture from the title alone. Use at most 8 words, with no quotation marks and no ending period.
- Titles of neighbouring scenes should differ.

The video is for this channel: ${preset.name} (${preset.description}), ${preset.aspectRatio}.`;

  const lines = units.map(
    (unit, index) =>
      `${unit.paragraphStart ? "¶ " : ""}[${index + 1}] ${unit.text}`,
  );
  const user = `The script has ${units.length} units:\n\n${lines.join("\n")}`;
  return { system, user };
}
