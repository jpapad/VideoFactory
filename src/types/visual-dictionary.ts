/**
 * Όρος του Εικαστικού Λεξικού: πώς περιγράφεται στο Midjourney ένα ελληνικό υλικό ή μια τεχνική
 * που ένα γενικό μοντέλο εικόνας δεν ξέρει (π.χ. «ξινομυζήθρα», «ντάκος»).
 */
export interface VisualTerm {
  id: string;
  /** Ο όρος στα ελληνικά, π.χ. «ντάκος». */
  term: string;
  /** Άλλες ονομασίες με την ίδια περιγραφή, π.χ. «παξιμάδι». */
  aliases: string[];
  /** Η οπτική περιγραφή στα αγγλικά, όπως μπαίνει στο imagePrompt. */
  description: string;
}

export type VisualTermInput = Omit<VisualTerm, "id">;
