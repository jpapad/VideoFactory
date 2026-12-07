// «Τι θα ήθελες να δημιουργήσεις;» (Idea Brainstormer): 6 προτάσεις επεισοδίων για ένα είδος.
// Με LLM, πρωτότυπες προτάσεις· χωρίς κλειδί, ένα τοπικό ελληνικό σετ ανά κατηγορία.
import { z } from "zod";
import type { ChannelPreset, Series, StoryBlueprint } from "../types/episode";
import { CONCRETE_BLUEPRINTS, STORY_BLUEPRINTS } from "./story-plan";

export const BRAINSTORM_COUNT = 6;
export const MAX_CATEGORY_LENGTH = 200;
export const MAX_EXCLUDED_TITLES = 60;

export interface IdeaSuggestion {
  title: string;
  hook: string;
  suggestedBlueprint: StoryBlueprint;
}

export type BrainstormSource = "llm" | "local";

export interface BrainstormResult {
  suggestions: IdeaSuggestion[];
  source: BrainstormSource;
  /** Το μοντέλο, όταν οι προτάσεις ήρθαν από LLM. */
  model?: string;
  /** Γιατί χρησιμοποιήθηκαν οι τοπικές προτάσεις, όταν υπήρχε κλειδί αλλά το LLM απέτυχε. */
  notice?: string;
}

/** Το σχήμα της απάντησης του LLM (strict structured output). */
export const brainstormLlmSchema = z.strictObject({
  suggestions: z.array(
    z.strictObject({
      title: z.string(),
      hook: z.string(),
      suggestedBlueprint: z.enum(CONCRETE_BLUEPRINTS),
    }),
  ),
});

export function getBrainstormJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(brainstormLlmSchema) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}

/** Σύγκριση τίτλων χωρίς τόνους, κεφαλαία, «Η/Ο/Το» και σημεία στίξης. */
export function titleKey(title: string): string {
  return title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("el")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(?:η|ο|το|οι|τα|the|a) /u, "");
}

const clip = (value: string, max: number) =>
  value.replace(/\s+/gu, " ").trim().slice(0, max);

/** Προτάσεις από LLM ή χρήστη: καθαρές, χωρίς διπλές και χωρίς όσες έχουν ήδη προταθεί. */
export function normalizeSuggestions(
  input: readonly { title: string; hook: string; suggestedBlueprint: string }[],
  excludeTitles: readonly string[] = [],
): IdeaSuggestion[] {
  const seen = new Set(excludeTitles.map(titleKey));
  const result: IdeaSuggestion[] = [];
  for (const raw of input) {
    const title = clip(raw.title.replace(/^["«]|["»]$/gu, ""), 120);
    const key = titleKey(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const blueprint = (STORY_BLUEPRINTS as readonly string[]).includes(
      raw.suggestedBlueprint,
    )
      ? (raw.suggestedBlueprint as StoryBlueprint)
      : "auto";
    result.push({ title, hook: clip(raw.hook, 240), suggestedBlueprint: blueprint });
    if (result.length === BRAINSTORM_COUNT) break;
  }
  return result;
}

export function buildBrainstormPrompt({
  categoryPrompt,
  preset,
  excludeTitles = [],
  series = null,
}: {
  categoryPrompt: string;
  preset?: ChannelPreset | null;
  excludeTitles?: readonly string[];
  /** Η επιλεγμένη σειρά του καναλιού: οι ιδέες ταιριάζουν σε αυτήν. Χωρίς σειρά, το prompt είναι όπως πριν. */
  series?: Pick<Series, "name" | "description"> | null;
}): { system: string; user: string } {
  const channelLine = preset
    ? `The active channel is "${preset.name}" (${preset.description}), format ${preset.aspectRatio}.${preset.scriptPersona?.trim() ? ` Channel voice: ${preset.scriptPersona.trim().slice(0, 800)}` : ""}`
    : "No specific channel is selected.";
  const channel = series
    ? `${channelLine} The ideas are new episodes of the channel's series "${series.name}"${series.description?.trim() ? ` (${series.description.trim()})` : ""}: they must fit this series.`
    : channelLine;
  const system = `You suggest episode ideas for a Greek faceless YouTube channel that makes narrated videos from still images. ${channel}

Suggest exactly ${BRAINSTORM_COUNT} original, specific episode ideas for the kind of content the user asks for, suited to this channel and its audience.
- title: the episode title in Greek, specific and concrete (a named tale, event, person, dish, myth or fact), at most 70 characters. Not a generic topic.
- hook: one Greek sentence (at most 20 words) that makes the viewer want to watch: a question, a surprising fact or the stakes.
- suggestedBlueprint: "fairytale" for tales and classic stories, "myth-vs-truth" for a belief to confirm or debunk, "fact-explainer" for facts, history and how-things-work, "recipe-steps" for recipes and how-to guides.
- Vary the ideas: different eras, places or angles. Only use facts you are confident are true.
- Never repeat or closely paraphrase an idea from the excluded list.`;
  const excluded = excludeTitles.length
    ? `\n\nAlready suggested (do not repeat):\n${excludeTitles
        .slice(0, MAX_EXCLUDED_TITLES)
        .map((title) => `- ${title}`)
        .join("\n")}`
    : "";
  return { system, user: `What I want to create:\n${categoryPrompt.trim()}${excluded}` };
}

// --- Τοπικές προτάσεις (χωρίς API key)

export type LocalCategory =
  | "fairytales"
  | "mythology"
  | "myth-busting"
  | "history"
  | "gastronomy"
  | "tech";

type Idea = readonly [title: string, hook: string];

const LOCAL_IDEAS: Record<
  LocalCategory,
  { blueprint: Exclude<StoryBlueprint, "auto">; ideas: readonly Idea[] }
> = {
  fairytales: {
    blueprint: "fairytale",
    ideas: [
      ["Η Χιονάτη και οι επτά νάνοι", "Ένας μαγικός καθρέφτης, ένα δηλητηριασμένο μήλο και επτά μικροί φίλοι που δεν τα παράτησαν."],
      ["Η Κοκκινοσκουφίτσα", "Ένα καλάθι για τη γιαγιά, ένα δάσος και ένας λύκος που ήξερε να μιλά γλυκά."],
      ["Ο Κοντορεβυθούλης", "Ήταν ο πιο μικρός από τα αδέρφια του, αλλά μόνο αυτός βρήκε τον δρόμο για το σπίτι."],
      ["Τα τρία γουρουνάκια", "Άχυρο, ξύλα ή τούβλα; Ένα σπίτι που άντεξε το φύσημα του λύκου."],
      ["Η Σταχτοπούτα", "Ένα γοβάκι, ένα μεσάνυχτο και μια κοπέλα που κανείς δεν πρόσεχε."],
      ["Ο Χάνσελ και η Γκρέτελ", "Δύο αδέρφια, ένα σπιτάκι από γλυκά και ένα κόλπο με ψίχουλα."],
      ["Το ασχημόπαπο", "Όλοι το κορόιδευαν, μέχρι τη μέρα που κοίταξε το είδωλό του στη λίμνη."],
      ["Ο Παπουτσωμένος Γάτος", "Ένας γάτος με μπότες έκανε έναν φτωχό μυλωνά άρχοντα, μόνο με την εξυπνάδα του."],
      ["Ο λαγός και η χελώνα", "Ο πιο γρήγορος έχασε τον αγώνα. Πώς τα κατάφερε η πιο αργή;"],
      ["Ο τζίτζικας και ο μέρμηγκας", "Όλο το καλοκαίρι τραγουδούσε. Τι έγινε όταν ήρθε ο χειμώνας;"],
      ["Η Ωραία Κοιμωμένη", "Μια κατάρα, ένα αδράχτι και ένας ύπνος που κράτησε εκατό χρόνια."],
      ["Η Ραπουνζέλ", "Ένας πύργος χωρίς πόρτα και τα πιο μακριά μαλλιά του κόσμου."],
      ["Ο Πινόκιο", "Ένας ξύλινος κούκλος που ήθελε να γίνει αληθινό παιδί, και μια μύτη που πρόδιδε κάθε ψέμα."],
      ["Η μικρή γοργόνα", "Έδωσε τη φωνή της για να περπατήσει στη στεριά. Άξιζε;"],
    ],
  },
  mythology: {
    blueprint: "fairytale",
    ideas: [
      ["Ο Δαίδαλος και ο Ίκαρος", "Φτερά από κερί και φτερά πουλιών, και μια συμβουλή που δεν ακούστηκε."],
      ["Ο Θησέας και ο Μινώταυρος", "Ένας λαβύρινθος χωρίς έξοδο και ένα κουβάρι κλωστή που έσωσε τον ήρωα."],
      ["Ο Προμηθέας και η φωτιά", "Έκλεψε τη φωτιά από τους θεούς για τους ανθρώπους, και πλήρωσε ακριβά."],
      ["Το κουτί της Πανδώρας", "Μια περιέργεια που άφησε ελεύθερα όλα τα δεινά. Τι έμεινε μέσα;"],
      ["Ο Ορφέας και η Ευρυδίκη", "Κατέβηκε στον Κάτω Κόσμο για την αγαπημένη του. Έπρεπε μόνο να μην κοιτάξει πίσω."],
      ["Ο Περσέας και η Μέδουσα", "Ένα βλέμμα που πέτρωνε και μια ασπίδα που έγινε καθρέφτης."],
      ["Οι δώδεκα άθλοι του Ηρακλή", "Δώδεκα αδύνατες αποστολές για τον πιο δυνατό ήρωα της Ελλάδας."],
      ["Ο Οδυσσέας και ο Κύκλωπας", "Πώς ξεγελάς έναν γίγαντα; Λέγοντάς του ότι σε λένε «Κανένα»."],
      ["Ο Ιάσονας και το Χρυσόμαλλο Δέρας", "Η Αργώ, πενήντα ήρωες και ένα δέρας που φύλαγε δράκος."],
      ["Ο βασιλιάς Μίδας", "Ό,τι άγγιζε γινόταν χρυσάφι. Ακόμη και το φαγητό του."],
      ["Ο Νάρκισσος και η Ηχώ", "Ερωτεύτηκε το είδωλό του, κι εκείνη έμεινε μόνο μια φωνή."],
      ["Η Περσεφόνη και οι εποχές", "Έξι σπόροι ροδιού εξηγούν γιατί έρχεται κάθε χρόνο ο χειμώνας."],
    ],
  },
  "myth-busting": {
    blueprint: "myth-vs-truth",
    ideas: [
      ["Φορούσαν οι Βίκινγκς κράνη με κέρατα;", "Η πιο γνωστή εικόνα τους γεννήθηκε σε μια όπερα του 19ου αιώνα."],
      ["Ήταν ο Ναπολέων κοντός;", "Ο «μικρός δεκανέας» είχε μάλλον κανονικό ύψος για την εποχή του."],
      ["Φαίνεται το Σινικό Τείχος από το διάστημα;", "Ο μύθος υπήρχε πριν καν πετάξει άνθρωπος στο διάστημα."],
      ["Ήταν λευκά τα αρχαία ελληνικά αγάλματα;", "Ο Παρθενώνας και τα αγάλματα ήταν κάποτε γεμάτα χρώματα."],
      ["Ο Κολόμβος απέδειξε ότι η Γη είναι στρογγυλή;", "Οι αρχαίοι Έλληνες είχαν μετρήσει την περιφέρειά της αιώνες νωρίτερα."],
      ["Έχουν τα χρυσόψαρα μνήμη τριών δευτερολέπτων;", "Πειράματα δείχνουν ότι θυμούνται για μήνες."],
      ["Είπε η Μαρία Αντουανέτα «Ας φάνε παντεσπάνι»;", "Η φράση κυκλοφορούσε πριν εκείνη φτάσει καν στη Γαλλία."],
      ["Δεν πέφτει ποτέ κεραυνός δύο φορές στο ίδιο σημείο;", "Τα ψηλά κτίρια χτυπιούνται πολλές φορές τον χρόνο."],
      ["Χρησιμοποιούμε μόνο το 10% του εγκεφάλου μας;", "Οι απεικονίσεις δείχνουν δραστηριότητα σε όλο τον εγκέφαλο."],
      ["Έπαιζε ο Νέρωνας λύρα όσο καιγόταν η Ρώμη;", "Οι ίδιοι οι αρχαίοι ιστορικοί δεν συμφωνούν για το πού βρισκόταν."],
      ["Κόβει τη χώνεψη το κολύμπι μετά το φαγητό;", "Η συμβουλή που όλοι ακούσαμε στις παραλίες, στο μικροσκόπιο."],
      ["Ο Αϊνστάιν έμεινε στην ίδια τάξη στα μαθηματικά;", "Ήταν από τους καλύτερους μαθητές της τάξης του."],
    ],
  },
  history: {
    blueprint: "fact-explainer",
    ideas: [
      ["Η εξέγερση του Πολυτεχνείου (1973)", "Τρεις μέρες του Νοέμβρη που σημάδεψαν το τέλος της δικτατορίας."],
      ["Ο Μηχανισμός των Αντικυθήρων", "Ένας «υπολογιστής» 2.000 ετών, βρέθηκε σε ένα ναυάγιο."],
      ["Η μάχη των Θερμοπυλών", "Τριακόσιοι Σπαρτιάτες, αλλά όχι μόνοι τους. Τι έγινε πραγματικά;"],
      ["Η έκρηξη της Θήρας", "Ένα από τα μεγαλύτερα ηφαίστεια της ιστορίας άλλαξε το Αιγαίο."],
      ["Ο Μέγας Αλέξανδρος και ο Γόρδιος δεσμός", "Κανείς δεν μπορούσε να τον λύσει. Εκείνος βρήκε άλλο τρόπο."],
      ["Το «Όχι» της 28ης Οκτωβρίου 1940", "Μια απάντηση τα ξημερώματα που έβαλε την Ελλάδα στον πόλεμο."],
      ["Η Μάχη του Μαραθώνα", "Ο δρομέας, η νίκη και ο αγώνας που πήρε το όνομά της."],
      ["Η Άλωση της Κωνσταντινούπολης (1453)", "Μια πόλη που άντεξε χίλια χρόνια, και τα τείχη που έπεσαν."],
      ["Η Ελληνική Επανάσταση του 1821", "Πώς ένας λαός χωρίς στρατό ξεκίνησε τον αγώνα για ανεξαρτησία."],
      ["Οι πρώτοι σύγχρονοι Ολυμπιακοί Αγώνες (1896)", "Αθήνα, 1896: ο Σπύρος Λούης και ο πρώτος μαραθώνιος."],
      ["Η Βιβλιοθήκη της Αλεξάνδρειας", "Η μεγαλύτερη βιβλιοθήκη του αρχαίου κόσμου. Πώς χάθηκε;"],
      ["Το παλάτι της Κνωσού", "Ο λαβύρινθος του μύθου ίσως ήταν ένα τεράστιο παλάτι."],
    ],
  },
  gastronomy: {
    blueprint: "recipe-steps",
    ideas: [
      ["Κρητικός ντάκος", "Παξιμάδι, ντομάτα, μυζήθρα και ελαιόλαδο: η πιο απλή και η πιο σωστή σαλάτα."],
      ["Μουσακάς", "Μελιτζάνες, κιμάς και μια μπεσαμέλ που φουσκώνει σωστά στον φούρνο."],
      ["Σπανακόπιτα με χωριάτικο φύλλο", "Το μυστικό είναι το φύλλο που ανοίγεις μόνος σου."],
      ["Γεμιστά λαδερά", "Ντομάτες και πιπεριές με ρύζι και μυρωδικά, όπως τα έψηνε η γιαγιά."],
      ["Φασολάδα", "Το «εθνικό φαγητό» της Ελλάδας σε μία κατσαρόλα."],
      ["Γαλακτομπούρεκο", "Τραγανό φύλλο, κρέμα σιμιγδαλιού και σιρόπι που πρέπει να πέσει σωστά."],
      ["Σουτζουκάκια σμυρνέικα", "Κύμινο, σάλτσα ντομάτας και μια συνταγή που ήρθε από τη Σμύρνη."],
      ["Παστίτσιο", "Τρεις στρώσεις, μία ταψιά και το κόλπο για να κόβεται όμορφα."],
      ["Λουκουμάδες με μέλι", "Αφράτοι, τραγανοί και ζεστοί: ένα γλυκό με ιστορία αιώνων."],
      ["Τζατζίκι", "Γιαούρτι, αγγούρι, σκόρδο: γιατί το στύψιμο κάνει όλη τη διαφορά."],
      ["Γιουβέτσι", "Κριθαράκι που μαγειρεύεται στον ζωμό του κρέατος, στη γάστρα."],
      ["Κρητικά καλιτσούνια", "Μικρές πίτες με μυζήθρα και δυόσμο, ψημένες ή τηγανητές."],
    ],
  },
  tech: {
    blueprint: "fact-explainer",
    ideas: [
      ["Το πρώτο «bug» ήταν ένας πραγματικός σκόρος", "Το 1947 βρέθηκε ένας σκόρος σε υπολογιστή και κολλήθηκε στο ημερολόγιο."],
      ["Γιατί τα πληκτρολόγια είναι QWERTY", "Μια διάταξη από την εποχή της γραφομηχανής που δεν αλλάξαμε ποτέ."],
      ["Πώς ταξιδεύει το internet κάτω από τη θάλασσα", "Σχεδόν όλη η κίνηση ανάμεσα στις ηπείρους περνά από καλώδια στον βυθό."],
      ["Το GPS χρειάζεται τη θεωρία της σχετικότητας", "Χωρίς τη διόρθωση του Αϊνστάιν, η θέση σου θα ξέφευγε χιλιόμετρα κάθε μέρα."],
      ["Το πρώτο SMS της ιστορίας", "1992: δύο λέξεις, «Merry Christmas», από υπολογιστή σε κινητό."],
      ["Το «Y2K»: η καταστροφή που δεν έγινε", "Γιατί όλος ο κόσμος φοβόταν την 1η Ιανουαρίου 2000."],
      ["Πώς δουλεύει η οθόνη αφής", "Το δάχτυλό σου αλλάζει ένα ηλεκτρικό πεδίο. Γι' αυτό δεν δουλεύει με γάντια."],
      ["Γιατί τα αεροπλάνα πετούν στα 10.000 μέτρα", "Εκεί ψηλά ο αέρας είναι αραιός, και αυτό είναι πλεονέκτημα."],
      ["Τι είναι το cloud στην πραγματικότητα", "Τα «σύννεφα» είναι τεράστια κτίρια γεμάτα υπολογιστές."],
      ["Πώς λειτουργεί ο φούρνος μικροκυμάτων", "Ανακαλύφθηκε τυχαία, από μια σοκολάτα που έλιωσε σε μια τσέπη."],
      ["Γιατί η μπαταρία του κινητού «γερνάει»", "Κάθε φόρτιση αφήνει ένα μικρό σημάδι στη χημεία της."],
      ["Ο Ήρων ο Αλεξανδρεύς και η πρώτη ατμομηχανή", "Μια περιστρεφόμενη σφαίρα με ατμό, σχεδόν 2.000 χρόνια πριν τη βιομηχανική επανάσταση."],
    ],
  },
};

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("el");

/** Η κατηγορία του τοπικού σετ από τις λέξεις του χρήστη (χωρίς τόνους και κεφαλαία). */
export function detectLocalCategory(categoryPrompt: string): LocalCategory | null {
  const text = fold(categoryPrompt);
  const has = (pattern: RegExp) => pattern.test(text);
  if (has(/αληθει|αληθινα|ψεμα|πιστευ|μυθος η|μυθοι κι|myth.*(truth|bust|fact)|debunk/u)) {
    return "myth-busting";
  }
  // Πριν από τη μυθολογία: το «παραμύθι» περιέχει το «μυθ».
  if (has(/παραμυθ|fairy|tale|νανουρισ|αισωπ/u)) return "fairytales";
  if (has(/μυθολογ|θεοι|θεων|ηρωες|ολυμπ|mytholog|odyss|οδυσσ|μυθ/u)) return "mythology";
  if (has(/παιδι|kids|child/u)) return "fairytales";
  if (has(/συνταγ|μαγειρ|φαγητ|γαστρονομ|κουζιν|γλυκα|πιτες|πιτα\b|recipe|food|cook|ψητ/u)) {
    return "gastronomy";
  }
  if (has(/τεχνολογ|tech|επιστημ|science|υπολογιστ|internet|ιντερνετ|κινητ|gadget|ai\b|διαστημ|φυσικ/u)) {
    return "tech";
  }
  if (has(/ιστορ|history|αρχαι|πολεμ|επαναστ|βυζαντ|μαχ/u)) return "history";
  return null;
}

/** Η κατηγορία που ταιριάζει σε ένα κανάλι, όταν το κείμενο δεν λέει κάτι συγκεκριμένο. */
function presetCategory(preset?: ChannelPreset | null): LocalCategory | null {
  const id = preset?.basedOn ?? preset?.id;
  switch (id) {
    case "gastronomy-16-9":
      return "gastronomy";
    case "kids-16-9":
      return "fairytales";
    case "history-16-9":
      return "history";
    case "myths-and-truths-9-16":
      return "myth-busting";
    case "explainer-shorts-9-16":
      return "tech";
    default:
      return null;
  }
}

const CATEGORY_ORDER = Object.keys(LOCAL_IDEAS) as LocalCategory[];

/**
 * 6 τοπικές προτάσεις: πρώτα από την κατηγορία του χρήστη (ή του καναλιού), χωρίς όσες έχουν
 * ήδη προταθεί, και αν τελειώσουν, από τις άλλες κατηγορίες. Αν έχουν προταθεί όλες,
 * ξεκινά πάλι από την αρχή.
 */
export function localSuggestions({
  categoryPrompt,
  preset,
  excludeTitles = [],
}: {
  categoryPrompt: string;
  preset?: ChannelPreset | null;
  excludeTitles?: readonly string[];
}): IdeaSuggestion[] {
  const primary = detectLocalCategory(categoryPrompt) ?? presetCategory(preset);
  // Χωρίς κατηγορία: λίγο από όλα, εναλλάξ.
  const order: LocalCategory[] = primary
    ? [primary, ...CATEGORY_ORDER.filter((category) => category !== primary)]
    : CATEGORY_ORDER;
  const pools = order.map((category) =>
    LOCAL_IDEAS[category].ideas.map(
      ([title, hook]): IdeaSuggestion => ({
        title,
        hook,
        suggestedBlueprint: LOCAL_IDEAS[category].blueprint,
      }),
    ),
  );
  const candidates = primary
    ? pools.flat()
    : Array.from({ length: Math.max(...pools.map((pool) => pool.length)) }, (_, i) =>
        pools.flatMap((pool) => (pool[i] ? [pool[i]] : [])),
      ).flat();
  const fresh = normalizeSuggestions(candidates, excludeTitles);
  if (fresh.length === BRAINSTORM_COUNT) return fresh;
  // Έχουν προταθεί σχεδόν όλες: συμπληρώνει από την αρχή.
  return normalizeSuggestions([...fresh, ...candidates]);
}
