import { z } from "zod";
import type {
  PronunciationRule,
  PronunciationRuleInput,
} from "../types/pronunciation";
import { idSchema } from "./episode-schema";

export const MAX_TERM_LENGTH = 100;
export const MAX_SPOKEN_FORM_LENGTH = 300;
export const MAX_PRONUNCIATION_RULES = 2000;

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label}: δεν μπορεί να είναι κενό`)
    .max(max, `${label}: έως ${max} χαρακτήρες`)
    .transform((value) => value.normalize("NFC"));

export const pronunciationInputSchema = z.object({
  term: text("Όρος", MAX_TERM_LENGTH),
  spokenForm: text("Προφορά", MAX_SPOKEN_FORM_LENGTH),
  caseSensitive: z.boolean().default(false),
  wholeWord: z.boolean().default(true),
}) satisfies z.ZodType<PronunciationRuleInput, unknown>;

export const pronunciationRuleSchema = pronunciationInputSchema.extend({
  id: idSchema,
}) satisfies z.ZodType<PronunciationRule, unknown>;

export const pronunciationFileSchema = z.object({
  rules: z.array(pronunciationRuleSchema).max(MAX_PRONUNCIATION_RULES),
});
