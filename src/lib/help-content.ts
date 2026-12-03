/**
 * Ενσωματωμένη βοήθεια του Studio: σύντομα κείμενα για κάθε λειτουργία. Τα διαβάζουν τα «?»
 * popovers και ο «Οδηγός Χρήσης». Κοινό για browser και tests, χωρίς `node:` imports.
 */

export const HELP_CATEGORIES = [
  { id: "setup", title: "1. Ρύθμιση & Presets" },
  { id: "create", title: "2. Δημιουργία & Σενάριο" },
  { id: "sound-style", title: "3. Ήχος & Στυλ" },
  { id: "finish", title: "4. Έλεγχος, Thumbnail & Export" },
] as const;

export type HelpCategoryId = (typeof HELP_CATEGORIES)[number]["id"];

export const HELP_TOPIC_IDS = [
  "presets-logo",
  "idea-recipe-url",
  "visual-dictionary",
  "pronunciation-dictionary",
  "scene-cards",
  "batch-audio",
  "music-sfx",
  "video-style",
  "thumbnail-studio",
  "preflight-export",
  "episode-library",
] as const;

export type HelpTopicId = (typeof HELP_TOPIC_IDS)[number];

export interface HelpTopic {
  id: HelpTopicId;
  category: HelpCategoryId;
  title: string;
  /** «Τι κάνει»: μία-δύο προτάσεις. */
  summary: string;
  /** «Πώς χρησιμοποιείται»: βήματα με τη σειρά. */
  steps: string[];
  tip?: string;
}

/** Με τη σειρά που εμφανίζονται στον οδηγό, μέσα σε κάθε στάδιο. */
export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: "episode-library",
    category: "setup",
    title: "Βιβλιοθήκη Επεισοδίων",
    summary:
      "Όλα τα επεισόδια, από όλα τα κανάλια, με auto-save. Κάθε επεισόδιο έχει τα δικά του αρχεία ήχου, εικόνων και μουσικής.",
    steps: [
      "Πάτησε «Βιβλιοθήκη» στο header για να δεις τα επεισόδια, με φίλτρα ανά κανάλι και κατάσταση.",
      "«Νέο Επεισόδιο» ξεκινά ένα καινούργιο επεισόδιο· «Άνοιγμα» φορτώνει ένα υπάρχον.",
      "«Duplicate» φτιάχνει αντίγραφο με δικά του αντίγραφα αρχείων: όποιο κι αν αλλάξεις, το άλλο μένει ίδιο.",
      "«Διαγραφή» (με επιβεβαίωση) σβήνει μόνο αρχεία που δεν χρησιμοποιεί κανένα άλλο επεισόδιο.",
    ],
    tip: "Η ένδειξη «Αποθηκεύτηκε» στο header δείχνει ότι κάθε αλλαγή έχει γραφτεί στο data/episodes/. Δεν χρειάζεται κουμπί αποθήκευσης.",
  },
  {
    id: "presets-logo",
    category: "setup",
    title: "Κανάλια, Duplicate & Λογότυπο",
    summary:
      "Το κανάλι (preset) ορίζει αναλογίες, χρώματα, γραμματοσειρές, ύφος σεναρίου, εμφάνιση και λογότυπο. Τα έτοιμα κανάλια δεν αλλάζουν· τα επεξεργάζεσαι ως αντίγραφα.",
    steps: [
      "Διάλεξε κανάλι για το επεισόδιο από τις κάρτες «Κανάλι».",
      "Πάτησε το εικονίδιο αντιγραφής σε μια κάρτα για να φτιάξεις custom κανάλι και άλλαξε όνομα, χρώματα, στυλ και persona.",
      "Στην ενότητα «Λογότυπο καναλιού» ανέβασε PNG, WebP ή SVG έως 2 MB, ιδανικά με διάφανο φόντο.",
      "Διάλεξε θέση (προτείνεται πάνω αριστερά) και αδιαφάνεια, και πάτησε «Αποθήκευση preset».",
      "Στο «Στυλ καρτών & βημάτων» διάλεξε θέμα για όλες τις κάρτες: Σκούρο γυαλί, Χαρτί, Υψηλή αντίθεση ή Καθαρό φωτεινό.",
      "Στην «Κάρτα Outro (Κλείσιμο)» γράψε τίτλο και υπότιτλο/CTA, διάλεξε αν φαίνεται το λογότυπο και αν μπαίνει αυτόματα στην τελευταία σκηνή.",
    ],
    tip: "Στα Shorts/Reels τα κουμπιά της πλατφόρμας είναι δεξιά και κάτω, γι' αυτό το λογότυπο προτείνεται πάνω αριστερά. Τα SVG με κώδικα ή εξωτερικούς συνδέσμους απορρίπτονται για ασφάλεια.",
  },
  {
    id: "idea-recipe-url",
    category: "create",
    title: "Δημιουργία από Ιδέα & Συνταγή από URL",
    summary:
      "Από μια ιδέα, ή από τη σελίδα μιας συνταγής, σε έτοιμο επεισόδιο: σκηνές, εκφώνηση, Midjourney prompts, κάρτες, SEO και άρθρο.",
    steps: [
      "Πάτησε «Δημιουργία από Ιδέα», διάλεξε κανάλι και αριθμό σκηνών και γράψε την ιδέα.",
      "Για συνταγή, βάλε το URL στο «URL Συνταγής» ή επικόλλησέ το στην Ιδέα: διαβάζεται πρώτα το Schema.org (JSON-LD), αλλιώς το HTML της σελίδας.",
      "Με API key πάτησε «Δημιουργία επεισοδίου» (1-Click). Χωρίς key, «Αντιγραφή Master Prompt», επικόλληση στο claude.ai και επικόλληση της απάντησης πίσω.",
      "Έλεγξε την προεπισκόπηση και πάτησε «Φόρτωση στο Studio», ως νέο επεισόδιο ή στο τέλος του τρέχοντος.",
    ],
    tip: "Τα υλικά, οι ποσότητες και τα βήματα της συνταγής περνούν αυτούσια στο prompt. Με «Χρήση φωτογραφίας άρθρου» η φωτογραφία μπαίνει στην 1η σκηνή.",
  },
  {
    id: "scene-cards",
    category: "create",
    title: "Σκηνές, Κίνηση & Κάρτες",
    summary:
      "Κάθε σκηνή είναι μία εικόνα με αργή κίνηση κάμερας, αφήγηση, υπότιτλους και προαιρετικά μια animated κάρτα.",
    steps: [
      "Γράψε τους υπότιτλους· το κείμενο εκφώνησης είναι προαιρετικό (αλλιώς διαβάζονται οι υπότιτλοι).",
      "Ανέβασε εικόνα ή αντίγραψε το Midjourney prompt της σκηνής.",
      "Διάλεξε κίνηση: Zoom In για λεπτομέρειες, Zoom Out για αποκάλυψη, Pan για τοπία.",
      "Διάλεξε κάρτα: Intro bumper (σκηνή 1), Υλικά, Badge βήματος, Fact callout ή Κάρτα κλεισίματος (τελευταία σκηνή).",
      "Στο Badge βήματος γράψε «Βήμα 1: Καβουρδίζουμε»: το «ΒΗΜΑ 1» γίνεται χωριστό σήμα και το υπόλοιπο τίτλος.",
    ],
    tip: "Το «Εισαγωγή Σεναρίου» σπάει ένα έτοιμο κείμενο σε σκηνές. Η εμφάνιση των καρτών ακολουθεί το «Στυλ καρτών & βημάτων» του καναλιού (αλλάζει ανά επεισόδιο στο Στυλ βίντεο). Η Κάρτα κλεισίματος με κενά πεδία παίρνει την Κάρτα Outro του καναλιού. Στο fact callout, ένας αριθμός στην αρχή (π.χ. 1.200) μετρά από το μηδέν.",
  },
  {
    id: "visual-dictionary",
    category: "create",
    title: "Εικαστικό Λεξικό",
    summary:
      "Λέει στο Midjourney πώς μοιάζουν ελληνικά υλικά και τεχνικές που δεν ξέρει με το όνομά τους (π.χ. ντάκος, ξινομυζήθρα).",
    steps: [
      "Πάτησε «Εικαστικό Λεξικό» για να δεις τους όρους και τις αγγλικές περιγραφές τους.",
      "Πρόσθεσε όρο με τις άλλες ονομασίες του (π.χ. ντάκος, παξιμάδι) και μια ακριβή οπτική περιγραφή στα αγγλικά.",
      "Έλεγξε στο πεδίο «Δοκιμή» ότι ο όρος αναγνωρίζεται σε μια πρόταση.",
      "Στη Δημιουργία από Ιδέα, οι όροι που υπάρχουν στην ιδέα ή στη συνταγή περνούν αυτόματα στο prompt.",
    ],
    tip: "Οι όροι αναγνωρίζονται σε κάθε κλίση και χωρίς τόνους: «ντάκους», «φύλλα κρούστας», «τσιγαρίζουμε».",
  },
  {
    id: "pronunciation-dictionary",
    category: "sound-style",
    title: "Λεξικό Προφοράς",
    summary:
      "Πώς διαβάζει η φωνή όρους που γράφονται αλλιώς: ξένες λέξεις, συντομογραφίες και μονάδες. Οι υπότιτλοι δεν αλλάζουν ποτέ.",
    steps: [
      "Πάτησε «Λεξικό Προφοράς» και γράψε τον όρο και πώς ακούγεται (π.χ. ChatGPT → Τσατ Τζι Πι Τι).",
      "Διάλεξε «μόνο ολόκληρη λέξη» και αν μετρούν τα κεφαλαία.",
      "Δες στη δοκιμαστική πρόταση πώς αλλάζει το κείμενο εκφώνησης.",
      "Ξαναφτιάξε τον ήχο των σκηνών: όσες επηρεάζονται εμφανίζονται ως «παλιός ήχος».",
    ],
    tip: "Οι μονάδες δουλεύουν και κολλητά σε αριθμό: «200γρ.» → «200 γραμμάρια», «180°C» → «180 βαθμούς Κελσίου». Για παύση γράψε κόμμα ή «…» στο κείμενο εκφώνησης.",
  },
  {
    id: "batch-audio",
    category: "sound-style",
    title: "Παραγωγή Ήχου",
    summary:
      "Φτιάχνει την αφήγηση κάθε σκηνής με ElevenLabs (ή δοκιμαστικό τόνο χωρίς κλειδί) και ορίζει τη διάρκειά της από τον ήχο.",
    steps: [
      "Σε μια σκηνή πάτησε «Generate Audio» για μία αφήγηση.",
      "Ή πάτησε «Generate All Audio» στη γραμμή εργαλείων: ο αριθμός δείχνει πόσες σκηνές χρειάζονται ήχο.",
      "Μετρούν οι σκηνές χωρίς ήχο και όσες έχουν «παλιό ήχο», δηλαδή άλλαξε το κείμενο ή το λεξικό μετά την ηχογράφηση.",
      "Μπορείς να ακυρώσεις τη μαζική παραγωγή· όσοι ήχοι έγιναν μένουν.",
    ],
    tip: "Αν ορίσεις διάρκεια σκηνής με το χέρι, ο νέος ήχος δεν την αλλάζει· το κουμπί δίπλα την επαναφέρει στη διάρκεια του ήχου.",
  },
  {
    id: "music-sfx",
    category: "sound-style",
    title: "Μουσική, Auto-Ducking & Ήχοι Μετάβασης",
    summary:
      "Μουσική υπόκρουση σε όλο το βίντεο, που χαμηλώνει αυτόματα όσο μιλά ο αφηγητής, και προαιρετικός ήχος σε κάθε αλλαγή σκηνής.",
    steps: [
      "Στη «Μουσική Υπόκρουση» ανέβασε δικό σου κομμάτι, διάλεξε έτοιμο ή άνοιξε το Music Pool (τοπική βιβλιοθήκη ή δωρεάν online).",
      "Ρύθμισε ένταση και ένταση κατά την αφήγηση (ducking)· η επανάληψη καλύπτει βίντεο μεγαλύτερα από το κομμάτι.",
      "Στο «Στυλ βίντεο» άνοιξε τον «Ήχο μετάβασης» και διάλεξε whoosh, γύρισμα σελίδας ή cinematic hit.",
      "Πάτησε την ακρόαση και κράτα την ένταση χαμηλά, κάτω από την αφήγηση.",
    ],
    tip: "Για κομμάτια του Free To Use, το attribution που ζητά η άδεια προστίθεται αυτόματα στην περιγραφή του SEO pack.",
  },
  {
    id: "video-style",
    category: "sound-style",
    title: "Στυλ Βίντεο: Υπότιτλοι, Εφέ, Μπάρα & Υδατογράφημα",
    summary:
      "Η εμφάνιση όλου του επεισοδίου, με live προεπισκόπηση. Ό,τι δεν αλλάξεις ακολουθεί το κανάλι.",
    steps: [
      "Διάλεξε στυλ υποτίτλων: Cinematic Box, Pop Karaoke (λέξη-λέξη, για Shorts), Storybook, Minimal Editorial ή Χάρτινη σημείωση (paper-note-top: κάρτα χαρτιού τετραδίου στην κορυφή, για Shorts/Reels).",
      "Διάλεξε ατμοσφαιρικό εφέ, π.χ. ατμός για ζεστά φαγητά, ηλιαχτίδες για καλοκαίρι, βινιέτα για αντίθεση.",
      "Άναψε ή σβήσε τη μπάρα προόδου και γράψε υδατογράφημα (ή πάτησε «Κανάλι»).",
      "Το «Όπως το κανάλι» επαναφέρει όλες τις ρυθμίσεις του καναλιού.",
    ],
    tip: "Τα εφέ είναι ντετερμινιστικά: κάθε καρέ υπολογίζεται από τον αριθμό του, οπότε το MP4 βγαίνει ίδιο με την προεπισκόπηση. Με τη Χάρτινη σημείωση στην κορυφή, οι κάρτες της σκηνής κατεβαίνουν αυτόματα πιο κάτω, ώστε να μην πέφτουν η μία πάνω στην άλλη.",
  },
  {
    id: "thumbnail-studio",
    category: "finish",
    title: "Thumbnail Studio",
    summary:
      "Φτιάχνει thumbnail YouTube 1280×720 JPG με τον τίτλο του επεισοδίου, στα χρώματα και τις γραμματοσειρές του καναλιού.",
    steps: [
      "Πάτησε «Thumbnail Studio» και διάλεξε φόντο: εικόνα σκηνής, δική σου εικόνα ή μόνο τα χρώματα του καναλιού.",
      "Γράψε τίτλο και badge, διάλεξε θέση κειμένου και πόσο σκουραίνει το φόντο.",
      "Πάτησε «Εξαγωγή 1280×720 JPG» για να αποθηκευτεί στο επεισόδιο και μετά «Λήψη JPG» για να το κατεβάσεις.",
    ],
    tip: "Το thumbnail prompt του SEO pack αντιγράφεται με ένα κλικ: φτιάξε εικόνα στο Midjourney και ανέβασέ την ως φόντο.",
  },
  {
    id: "preflight-export",
    category: "finish",
    title: "Pre-Flight QA & Export MP4",
    summary:
      "Πριν την εξαγωγή, τέσσερις έλεγχοι (εικόνες, ήχος, πυκνότητα υποτίτλων, safe zones στα 9:16). Μετά, MP4 στον υπολογιστή σου.",
    steps: [
      "Δες τους ελέγχους στο panel «Εξαγωγή» και άνοιξε όποιον έχει προειδοποίηση.",
      "Πάτησε τη σκηνή που αναφέρεται για να πας κατευθείαν σε αυτήν και να τη διορθώσεις.",
      "Πάτησε «Export MP4» (ή «Export Anyway» αν θέλεις να προχωρήσεις με προειδοποιήσεις).",
      "Μόλις τελειώσει, κατέβασε το αρχείο· το επεισόδιο γίνεται «Exported».",
    ],
    tip: "Το πρώτο export κατεβάζει μία φορά ένα headless Chrome (περίπου 100 MB). Μετά, 30 δευτερόλεπτα βίντεο βγαίνουν σε περίπου 20 δευτερόλεπτα.",
  },
];

export function getHelpTopic(id: HelpTopicId): HelpTopic {
  const topic = HELP_TOPICS.find((item) => item.id === id);
  if (!topic) throw new Error(`Άγνωστο θέμα βοήθειας: ${id}`);
  return topic;
}

/** Πεζά, χωρίς τόνους και διαλυτικά, τελικό σίγμα ως σ: «Λογότυπο» = «λογοτυπο». */
export function normalizeHelpText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("el")
    .replaceAll("ς", "σ");
}

const searchableText = (topic: HelpTopic) =>
  normalizeHelpText(
    [topic.title, topic.summary, ...topic.steps, topic.tip ?? "", topic.id].join(" "),
  );

/**
 * Τα θέματα που περιέχουν όλες τις λέξεις της αναζήτησης (σε τίτλο, περιγραφή, βήματα ή tip),
 * χωρίς τόνους και κεφαλαία. Κενή αναζήτηση = όλα.
 */
export function searchHelpTopics(
  query: string,
  topics: readonly HelpTopic[] = HELP_TOPICS,
): HelpTopic[] {
  const words = normalizeHelpText(query).split(/\s+/u).filter(Boolean);
  if (words.length === 0) return [...topics];
  return topics.filter((topic) => {
    const text = searchableText(topic);
    return words.every((word) => text.includes(word));
  });
}

/** Ανά στάδιο παραγωγής, με τη σειρά των σταδίων· στάδια χωρίς θέματα παραλείπονται. */
export function groupHelpTopics(
  topics: readonly HelpTopic[],
): { category: (typeof HELP_CATEGORIES)[number]; topics: HelpTopic[] }[] {
  return HELP_CATEGORIES.map((category) => ({
    category,
    topics: topics.filter((topic) => topic.category === category.id),
  })).filter((group) => group.topics.length > 0);
}

// --- Θέση του popover

export interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Απόσταση από τις άκρες της οθόνης και από το κουμπί. */
export const POPOVER_MARGIN = 8;
export const POPOVER_GAP = 6;

/**
 * Πού μπαίνει το popover ώστε να μη βγαίνει από την οθόνη: κάτω από το κουμπί, στοιχισμένο
 * αριστερά του· αν δεν χωρά κάτω, από πάνω· αν δεν χωρά ούτε εκεί, όπου υπάρχει περισσότερος
 * χώρος, με όριο ύψους. Οριζόντια μετακινείται μέσα στην οθόνη.
 */
export function placePopover(
  anchor: Rect,
  popover: { width: number; height: number },
  viewport: { width: number; height: number },
): { top: number; left: number; maxHeight: number; side: "below" | "above" } {
  const width = Math.min(popover.width, viewport.width - 2 * POPOVER_MARGIN);
  const left = Math.min(
    Math.max(POPOVER_MARGIN, anchor.left),
    Math.max(POPOVER_MARGIN, viewport.width - width - POPOVER_MARGIN),
  );
  const below = anchor.top + anchor.height + POPOVER_GAP;
  const spaceBelow = viewport.height - below - POPOVER_MARGIN;
  const spaceAbove = anchor.top - POPOVER_GAP - POPOVER_MARGIN;
  if (popover.height <= spaceBelow || spaceBelow >= spaceAbove) {
    return {
      top: below,
      left,
      maxHeight: Math.max(0, spaceBelow),
      side: "below",
    };
  }
  const height = Math.min(popover.height, spaceAbove);
  return {
    top: anchor.top - POPOVER_GAP - height,
    left,
    maxHeight: Math.max(0, spaceAbove),
    side: "above",
  };
}
