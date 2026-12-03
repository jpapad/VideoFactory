/** Κανόνας του λεξικού προφοράς: πώς διαβάζει το TTS έναν όρο που γράφεται αλλιώς. */
export interface PronunciationRule {
  id: string;
  /** Ο όρος όπως εμφανίζεται στους υπότιτλους, π.χ. «ChatGPT». */
  term: string;
  /** Η φωνητική γραφή που στέλνεται στο TTS, π.χ. «Τσατ Τζι Πι Τι». */
  spokenForm: string;
  /** Αν true, το «AI» δεν ταιριάζει με το «ai». */
  caseSensitive: boolean;
  /** Αν true, το «AI» δεν ταιριάζει μέσα σε άλλη λέξη (π.χ. «PAID»). */
  wholeWord: boolean;
}

export type PronunciationRuleInput = Omit<PronunciationRule, "id">;
